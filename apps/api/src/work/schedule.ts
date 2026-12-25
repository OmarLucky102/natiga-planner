import { randomUUID } from 'node:crypto';
import { dayStart, type LocalDate, repeatsOn, todayIn, type User } from '@life/contract';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../core/database.js';
import { tasks, taskPostponements, taskRepeats } from '../db/schema.js';
import { invalid } from './invalid.js';
import { toRepeat } from './repeat-rule.js';

export const pastDay = (field: string) => invalid(field, 'This day has passed');

/**
 * Moves open tasks to a day, or off the calendar, and keeps the history of postponements: the spec's rule 4.
 * `field` names the date in the request, for the error. With `undo`, no postponement is written.
 */
export async function reschedule(
  tx: Tx,
  user: User,
  open: { id: string; plannedDate: LocalDate | null }[],
  toDate: LocalDate | null,
  field: 'plannedDate' | 'toDate',
  undo = false,
): Promise<void> {
  const moving = open.filter((task) => task.plannedDate !== toDate);
  if (moving.length === 0) return;
  const now = new Date();
  const today = todayIn(user.timeZone, now);

  const undone = toDate === null ? new Set<string>() : await postponedToday(tx, user, moving.map((task) => task.id), toDate, today);
  if (toDate !== null && toDate < today && undone.size < moving.length) throw pastDay(field);
  if (toDate !== null && undone.size > 0) {
    await tx
      .delete(taskPostponements)
      .where(and(eq(taskPostponements.userId, user.id), inArray(taskPostponements.taskId, [...undone]), gte(taskPostponements.fromDate, toDate)));
  }

  // The new day is today or later here, so leaving a day that had arrived always means moving forward.
  const postponements = moving.flatMap(({ id, plannedDate }) =>
    plannedDate !== null && plannedDate <= today && !undo && !undone.has(id)
      ? [{ id: randomUUID(), userId: user.id, taskId: id, fromDate: plannedDate, toDate, createdAt: now }]
      : [],
  );
  if (postponements.length > 0) {
    await tx
      .insert(taskPostponements)
      .values(postponements)
      .onConflictDoUpdate({
        target: [taskPostponements.userId, taskPostponements.taskId, taskPostponements.fromDate],
        set: { toDate: sql`excluded.to_date`, createdAt: sql`excluded.created_at` },
      });
  }

  await tx
    .update(tasks)
    .set({ plannedDate: toDate, dayOrder: null, updatedAt: now })
    .where(and(eq(tasks.userId, user.id), inArray(tasks.id, moving.map((task) => task.id))));
  if (toDate !== null) await standFor(tx, user, moving.map((task) => task.id), toDate);
}

/** A repeating task that is put on a day of its rule stands for that day from now on. */
async function standFor(tx: Tx, user: User, taskIds: string[], date: LocalDate): Promise<void> {
  const theirs = and(eq(taskRepeats.userId, user.id), inArray(taskRepeats.taskId, taskIds));
  const rules = await tx.select().from(taskRepeats).where(theirs);
  const ids = rules.filter((rule) => repeatsOn(toRepeat(rule)!, date)).map((rule) => rule.taskId);
  if (ids.length > 0) await tx.update(taskRepeats).set({ date }).where(and(eq(taskRepeats.userId, user.id), inArray(taskRepeats.taskId, ids)));
}

/** Which of these tasks were moved off `fromDate` today, so that moving them back is an undo. */
async function postponedToday(tx: Tx, user: User, taskIds: string[], fromDate: LocalDate, today: LocalDate): Promise<Set<string>> {
  const rows = await tx
    .select({ taskId: taskPostponements.taskId })
    .from(taskPostponements)
    .where(
      and(
        eq(taskPostponements.userId, user.id),
        inArray(taskPostponements.taskId, taskIds),
        eq(taskPostponements.fromDate, fromDate),
        gte(taskPostponements.createdAt, new Date(dayStart(today, user.timeZone))),
      ),
    );
  return new Set(rows.map((row) => row.taskId));
}
