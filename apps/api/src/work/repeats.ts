import { randomUUID } from 'node:crypto';
import { addDays, type LocalDate, nextRepeat, type Repeat, repeatsOn, todayIn, type User } from '@life/contract';
import { and, eq, inArray, isNull, notExists, type SQL, sql } from 'drizzle-orm';
import type { Tx } from '../core/database.js';
import { projects, taskLabels, taskRepeats, tasks, timeEntries } from '../db/schema.js';
import { invalid } from './invalid.js';
import { toRepeat, toRule } from './repeat-rule.js';
import { reschedule } from './schedule.js';

const latest = (...dates: (LocalDate | null)[]): LocalDate => dates.reduce<LocalDate>((last, date) => (date && date > last ? date : last), '');
const yesterday = (user: User, now: Date) => addDays(todayIn(user.timeZone, now), -1);
const ownRepeat = (user: User, taskId: string) => and(eq(taskRepeats.userId, user.id), eq(taskRepeats.taskId, taskId));

async function findRepeat(tx: Tx, user: User, taskId: string): Promise<{ repeat: Repeat; date: LocalDate } | undefined> {
  const row = await tx.select().from(taskRepeats).where(ownRepeat(user, taskId)).get();
  const repeat = row && toRepeat(row);
  return repeat ? { repeat, date: row.date } : undefined;
}

export const isRepeating = async (tx: Tx, user: User, taskId: string) => (await findRepeat(tx, user, taskId)) !== undefined;

/** Gives an open task its rule and, unless it is on a day of it, its first day. Null ends the repeating. */
export async function setRepeat(tx: Tx, user: User, taskId: string, repeat: Repeat | null): Promise<void> {
  if (repeat === null) {
    await tx.delete(taskRepeats).where(ownRepeat(user, taskId));
    return;
  }
  const task = await tx
    .select({ id: tasks.id, plannedDate: tasks.plannedDate, kind: projects.kind, status: projects.status })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.userId, tasks.userId), eq(projects.id, tasks.projectId)))
    .where(and(eq(tasks.userId, user.id), eq(tasks.id, taskId)))
    .get();
  // A course is as long as its lessons: a task that always comes back would keep it from ever ending.
  if (!task || task.kind === 'course') throw invalid('repeat', 'Lessons of a course do not repeat');
  const now = new Date();
  const stays = task.plannedDate !== null && repeatsOn(repeat, task.plannedDate);
  const date = stays ? task.plannedDate! : nextRepeat(repeat, yesterday(user, now));
  // Choosing the days is planning: only a task that is already late was postponed by it.
  if (task.status === 'active') await reschedule(tx, user, [task], date, 'plannedDate', task.plannedDate === todayIn(user.timeZone, now));
  const rule = { ...toRule(repeat), date };
  await tx.insert(taskRepeats).values({ taskId, userId: user.id, ...rule }).onConflictDoUpdate({ target: taskRepeats.taskId, set: rule });
}

/** After a task is finished: creates it again for its next day, as it was, and hands the rule on. */
export async function createNext(tx: Tx, user: User, taskId: string, now: Date): Promise<void> {
  const found = await findRepeat(tx, user, taskId);
  if (!found) return;
  const lastPosition = tx
    .select({ last: sql`max(position)` })
    .from(sql`tasks as others`)
    .where(sql`others.user_id = ${tasks.userId} and others.project_id = ${tasks.projectId}`);
  const row = await tx
    .select({
      projectId: tasks.projectId, title: tasks.title, note: tasks.note, url: tasks.url, priority: tasks.priority,
      plannedTime: tasks.plannedTime, plannedMinutes: tasks.plannedMinutes, plannedDate: tasks.plannedDate, status: projects.status,
      position: sql<number>`${lastPosition} + 1`,
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.userId, tasks.userId), eq(projects.id, tasks.projectId)))
    .where(and(eq(tasks.userId, user.id), eq(tasks.id, taskId)))
    .get();
  if (!row) return;
  const { status, plannedDate, ...copied } = row;
  const date = nextRepeat(found.repeat, latest(todayIn(user.timeZone, now), plannedDate, found.date));
  const id = randomUUID();
  await tx.insert(tasks).values({ id, userId: user.id, ...copied, plannedDate: status === 'active' ? date : null, createdAt: now, updatedAt: now });
  const labelled = await tx.select({ labelId: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.userId, user.id), eq(taskLabels.taskId, taskId)));
  if (labelled.length > 0) await tx.insert(taskLabels).values(labelled.map(({ labelId }) => ({ userId: user.id, taskId: id, labelId })));
  await tx.update(taskRepeats).set({ taskId: id, previousTaskId: taskId, date }).where(ownRepeat(user, taskId));
}

/**
 * Before a finished task is opened again: takes back the one that finishing it created, if nothing was done to that
 * one since. Otherwise the new one keeps the rule, and the reopened task no longer repeats.
 */
export async function takeBackNext(tx: Tx, user: User, taskId: string): Promise<void> {
  const next = await tx
    .select({ id: tasks.id, date: taskRepeats.date })
    .from(taskRepeats)
    .innerJoin(tasks, and(eq(tasks.userId, taskRepeats.userId), eq(tasks.id, taskRepeats.taskId)))
    .where(
      and(
        eq(taskRepeats.userId, user.id),
        eq(taskRepeats.previousTaskId, taskId),
        isNull(tasks.completedAt),
        eq(tasks.updatedAt, tasks.createdAt),
        notExists(tx.select({ id: timeEntries.id }).from(timeEntries).where(and(eq(timeEntries.userId, tasks.userId), eq(timeEntries.taskId, tasks.id)))),
      ),
    )
    .get();
  if (!next) return;
  const reopened = await tx.select({ plannedDate: tasks.plannedDate }).from(tasks).where(and(eq(tasks.userId, user.id), eq(tasks.id, taskId))).get();
  // The rule moves first: it would be deleted with its task.
  await tx.update(taskRepeats).set({ taskId, previousTaskId: null, date: reopened?.plannedDate ?? next.date }).where(ownRepeat(user, next.id));
  await tx.delete(tasks).where(and(eq(tasks.userId, user.id), eq(tasks.id, next.id)));
}

/** Leaves this occurrence out. It is a move like any other, so a day that had come counts it as postponed. */
export async function skipToNext(tx: Tx, user: User, task: { id: string; plannedDate: LocalDate | null; completedAt: Date | null }): Promise<void> {
  const found = await findRepeat(tx, user, task.id);
  if (!found || task.completedAt !== null) throw invalid('repeat', 'Only an open task that repeats can be skipped');
  const date = nextRepeat(found.repeat, latest(yesterday(user, new Date()), task.plannedDate, found.date));
  await reschedule(tx, user, [task], date, 'plannedDate');
}

/** When a project is active again, its repeating tasks, which lost their day with the pause, get their next one. */
export async function planAgain(tx: Tx, user: User, projectId: string, now: Date): Promise<void> {
  const waiting = await tx
    .select({ id: tasks.id, weekdays: taskRepeats.weekdays, monthDay: taskRepeats.monthDay })
    .from(tasks)
    .innerJoin(taskRepeats, and(eq(taskRepeats.userId, tasks.userId), eq(taskRepeats.taskId, tasks.id)))
    .where(and(eq(tasks.userId, user.id), eq(tasks.projectId, projectId), isNull(tasks.completedAt), isNull(tasks.plannedDate)));
  if (waiting.length === 0) return;
  const dates = new Map(waiting.map(({ id, ...rule }) => [id, nextRepeat(toRepeat(rule)!, yesterday(user, now))]));
  const ids = [...dates.keys()];
  await tx
    .update(tasks)
    .set({ plannedDate: byId(tasks.id, dates), dayOrder: null, updatedAt: now })
    .where(and(eq(tasks.userId, user.id), inArray(tasks.id, ids)));
  await tx
    .update(taskRepeats)
    .set({ date: byId(taskRepeats.taskId, dates) })
    .where(and(eq(taskRepeats.userId, user.id), inArray(taskRepeats.taskId, ids)));
}

/** A different value for each row, in one statement. */
export const byId = <Value extends string | number>(column: typeof tasks.id | typeof taskRepeats.taskId, values: Map<string, Value>): SQL<Value> =>
  sql`case ${column} ${sql.join([...values].map(([id, value]) => sql`when ${id} then ${value}`), sql` `)} end`;
