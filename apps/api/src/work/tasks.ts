import { randomUUID } from 'node:crypto';
import { type LocalDate, MAX_COURSE_TASKS, type ProjectKind, type Task, type TaskDetail, todayIn, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { notFound } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { projects, taskLabels, tasks, taskPostponements, timeEntries } from '../db/schema.js';
import { toTimeEntry } from './entries.js';
import { invalid } from './invalid.js';
import { hasLabel, setTaskLabels } from './labels.js';
import { ownProject } from './project.reader.js';
import { byId, isRepeating, setRepeat, skipToNext } from './repeats.js';
import { pastDay, reschedule } from './schedule.js';
import { ownTask, readTask, readTasks } from './task.reader.js';

@Injectable()
export class Tasks {
  constructor(@Inject(Database) private readonly database: Database) {}

  async list(userId: string, { projectId, labelId, state, scheduled, limit }: InputOf<'listTasks'>['query']): Promise<Task[]> {
    const { db } = this.database;
    const where = and(
      projectId === undefined ? undefined : eq(tasks.projectId, projectId),
      labelId === undefined ? undefined : hasLabel(db, labelId),
      state === 'open' ? isNull(tasks.completedAt) : undefined,
      state === 'done' ? isNotNull(tasks.completedAt) : undefined,
      scheduled === true ? isNotNull(tasks.plannedDate) : undefined,
      scheduled === false ? isNull(tasks.plannedDate) : undefined,
      scheduled === false && projectId === undefined ? eq(projects.status, 'active') : undefined,
    );
    const orderBy = state === 'done' ? [desc(tasks.completedAt), desc(tasks.id)] : undefined;
    const found = await readTasks(db, userId, where, { orderBy, limit });
    if (found.length === 0 && projectId !== undefined) {
      const project = await db.select({ id: projects.id }).from(projects).where(ownProject(userId, projectId)).get();
      if (!project) throw notFound('Project');
    }
    return found;
  }

  async get(userId: string, id: string): Promise<TaskDetail> {
    const { db } = this.database;
    const [task, extra, entries, postponements] = await Promise.all([
      readTask(db, userId, id),
      db.select({ note: tasks.note, createdAt: tasks.createdAt }).from(tasks).where(ownTask(userId, id)).get(),
      db
        .select()
        .from(timeEntries)
        .where(and(eq(timeEntries.userId, userId), eq(timeEntries.taskId, id)))
        .orderBy(desc(timeEntries.startedAt), desc(timeEntries.createdAt)),
      db
        .select()
        .from(taskPostponements)
        .where(and(eq(taskPostponements.userId, userId), eq(taskPostponements.taskId, id)))
        .orderBy(desc(taskPostponements.createdAt), desc(taskPostponements.fromDate)),
    ]);
    if (!extra) throw notFound('Task');
    return {
      ...task,
      note: extra.note,
      createdAt: extra.createdAt.toISOString(),
      entries: entries.map(toTimeEntry),
      postponements: postponements.map(({ fromDate, toDate, createdAt }) => ({ fromDate, toDate, createdAt: createdAt.toISOString() })),
    };
  }

  create(user: User, body: InputOf<'createTask'>['body']): Promise<Task> {
    const { projectId, ...fields } = body;
    return this.database.write(async (tx) => {
      const id = randomUUID();
      const now = new Date();
      if (fields.plannedDate && fields.plannedDate < todayIn(user.timeZone, now)) throw pastDay('plannedDate');
      const place = await lastPlace(tx, user.id, projectId === undefined ? eq(projects.isInbox, true) : eq(projects.id, projectId));
      const { kind: _, ...at } = place;
      await tx.insert(tasks).values({ id, userId: user.id, ...fields, ...at, createdAt: now, updatedAt: now });
      return readTask(tx, user.id, id);
    });
  }

  update(user: User, id: string, patch: InputOf<'updateTask'>['body']): Promise<Task> {
    const { projectId, plannedDate, completedAt, repeat, labelIds, ...fields } = patch;
    return this.database.write(async (tx) => {
      const before = await tx
        .select({ id: tasks.id, projectId: tasks.projectId, plannedDate: tasks.plannedDate, completedAt: tasks.completedAt, priority: tasks.priority })
        .from(tasks)
        .where(ownTask(user.id, id))
        .get();
      if (!before) throw notFound('Task');
      const finished = before.completedAt !== null;
      const now = new Date();
      const finishedAt = completedAt === undefined ? undefined : new Date(completedAt);
      if (finishedAt && !finished) throw invalid('completedAt', 'The task is not finished');
      if (finishedAt && finishedAt > now) throw invalid('completedAt', 'This time has not come yet');

      if (finished && repeat !== undefined) throw invalid('repeat', 'The task is finished');

      const newProject = projectId !== undefined && projectId !== before.projectId;
      const { kind, ...place } = newProject ? await lastPlace(tx, user.id, eq(projects.id, projectId)) : {};
      if (kind === 'course' && repeat !== null && (await isRepeating(tx, user, id))) throw invalid('projectId', 'Lessons of a course do not repeat');
      const dayOrder = fields.priority !== undefined && fields.priority !== before.priority ? null : undefined;
      // The day of a finished task is only a note about the past: any day will do, and it is not a postponement.
      const freely = finished ? { plannedDate } : {};
      await tx.update(tasks).set({ ...fields, ...place, ...freely, dayOrder, completedAt: finishedAt, updatedAt: now }).where(ownTask(user.id, id));
      if (!finished && plannedDate !== undefined) await reschedule(tx, user, [before], plannedDate, 'plannedDate');
      if (labelIds) await setTaskLabels(tx, user.id, id, labelIds);
      if (repeat !== undefined) await setRepeat(tx, user, id, repeat);
      return readTask(tx, user.id, id);
    });
  }

  /** Answers with the open tasks among them, where they are now. */
  move(user: User, { taskIds, toDate, undo }: InputOf<'moveTasks'>['body']): Promise<Task[]> {
    const ids = [...new Set(taskIds)];
    return this.database.write(async (tx) => {
      const found = await tx
        .select({ id: tasks.id, plannedDate: tasks.plannedDate, completedAt: tasks.completedAt })
        .from(tasks)
        .where(and(eq(tasks.userId, user.id), inArray(tasks.id, ids)));
      if (found.length < ids.length) throw notFound('Task');
      const open = found.filter((task) => task.completedAt === null);
      await reschedule(tx, user, open, toDate, 'toDate', undo);
      return readTasks(tx, user.id, inArray(tasks.id, open.map((task) => task.id)));
    });
  }

  /** The first task named comes first. Later tasks of that day find their place around these by priority. */
  order(user: User, taskIds: string[]): Promise<void> {
    const ids = [...new Set(taskIds)];
    return this.database.write(async (tx) => {
      const ordered = and(eq(tasks.userId, user.id), inArray(tasks.id, ids));
      const found = await tx.select({ plannedDate: tasks.plannedDate, completedAt: tasks.completedAt }).from(tasks).where(ordered);
      if (found.length < ids.length) throw notFound('Task');
      const day = found[0]?.plannedDate;
      if (!day || found.some((task) => task.plannedDate !== day || task.completedAt !== null)) {
        throw invalid('taskIds', 'These are not open tasks of one day');
      }
      await tx.update(tasks).set({ dayOrder: byId(tasks.id, new Map(ids.map((id, index) => [id, index + 1]))) }).where(ordered);
    });
  }

  /** What the task is goes with it, but not what happened to it: its sessions, postponements, finish and repeating. */
  copy(user: User, id: string, plannedDate: LocalDate): Promise<Task> {
    return this.database.write(async (tx) => {
      const now = new Date();
      if (plannedDate < todayIn(user.timeZone, now)) throw pastDay('toDate');
      const task = await tx
        .select({
          projectId: tasks.projectId, title: tasks.title, note: tasks.note, url: tasks.url,
          plannedTime: tasks.plannedTime, plannedMinutes: tasks.plannedMinutes, priority: tasks.priority,
        })
        .from(tasks)
        .where(ownTask(user.id, id))
        .get();
      if (!task) throw notFound('Task');
      const { position } = await lastPlace(tx, user.id, eq(projects.id, task.projectId));
      const copyId = randomUUID();
      await tx.insert(tasks).values({ id: copyId, userId: user.id, ...task, plannedDate, position, createdAt: now, updatedAt: now });
      const labelled = await tx.select({ labelId: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.userId, user.id), eq(taskLabels.taskId, id)));
      if (labelled.length > 0) await tx.insert(taskLabels).values(labelled.map(({ labelId }) => ({ userId: user.id, taskId: copyId, labelId })));
      return readTask(tx, user.id, copyId);
    });
  }

  skip(user: User, id: string): Promise<Task> {
    return this.database.write(async (tx) => {
      const task = await tx
        .select({ id: tasks.id, plannedDate: tasks.plannedDate, completedAt: tasks.completedAt })
        .from(tasks)
        .where(ownTask(user.id, id))
        .get();
      if (!task) throw notFound('Task');
      await skipToNext(tx, user, task);
      return readTask(tx, user.id, id);
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(tasks).where(ownTask(userId, id)).returning({ id: tasks.id }));
    if (deleted.length === 0) throw notFound('Task');
  }
}

/** The place after the last task of a project. */
async function lastPlace(tx: Tx, userId: string, where: SQL): Promise<{ projectId: string; position: number; kind: ProjectKind }> {
  const project = await tx
    .select({ id: projects.id, kind: projects.kind, position: sql<number>`coalesce(max(${tasks.position}), 0) + 1`, taskCount: count(tasks.id) })
    .from(projects)
    .leftJoin(tasks, and(eq(tasks.userId, projects.userId), eq(tasks.projectId, projects.id)))
    .where(and(eq(projects.userId, userId), where))
    .groupBy(projects.id)
    .get();
  if (!project) throw notFound('Project');
  if (project.kind === 'course' && project.taskCount >= MAX_COURSE_TASKS) {
    throw invalid('projectId', `A course holds at most ${MAX_COURSE_TASKS} tasks`);
  }
  return { projectId: project.id, position: project.position, kind: project.kind };
}
