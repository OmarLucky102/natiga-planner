import { randomUUID } from 'node:crypto';
import { type Project, todayIn, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { ApiException, notFound, violates } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { areas, projects, tasks, timeEntries } from '../db/schema.js';
import { areaOrder } from './areas.js';
import { invalid } from './invalid.js';
import { setProjectLabels } from './labels.js';
import { appendLessons } from './lessons.js';
import { ownProject, readProject, readProjects } from './project.reader.js';
import { planAgain } from './repeats.js';
import { closeRunning } from './timer.js';

const inboxProtected = () => new ApiException('INBOX_PROTECTED', 'The inbox cannot be deleted, paused or finished');

function areaMissing(error: unknown): never {
  throw violates(error, 'FOREIGN KEY') ? notFound('Area') : error;
}

@Injectable()
export class Projects {
  constructor(@Inject(Database) private readonly database: Database) {}

  list(user: User, { kind, status }: InputOf<'listProjects'>['query']): Promise<Project[]> {
    return readProjects(this.database.db, user, and(kind && eq(projects.kind, kind), status && eq(projects.status, status)));
  }

  get(user: User, id: string): Promise<Project> {
    return readProject(this.database.db, user, id);
  }

  create(user: User, body: InputOf<'createProject'>['body']): Promise<Project> {
    const { lessonCount, ...fields } = body;
    return this.database.write(async (tx) => {
      const id = randomUUID();
      const now = new Date();
      const areaId = body.areaId ?? (await firstAreaId(tx, user.id));
      await tx.insert(projects).values({ id, userId: user.id, ...fields, areaId, createdAt: now, updatedAt: now }).catch(areaMissing);
      if (lessonCount) await appendLessons(tx, user, id, lessonCount);
      return readProject(tx, user, id);
    });
  }

  update(user: User, id: string, body: InputOf<'updateProject'>['body']): Promise<Project> {
    const { labelIds, ...patch } = body;
    return this.database.write(async (tx) => {
      const before = await tx
        .select({ status: projects.status, isInbox: projects.isInbox, startDate: projects.startDate, dueDate: projects.dueDate })
        .from(projects)
        .where(ownProject(user.id, id))
        .get();
      if (!before) throw notFound('Project');
      const after = { ...before, ...patch };
      if (after.startDate && after.dueDate && after.startDate > after.dueDate) throw invalid('dueDate', 'Due date is before the start date');
      const now = new Date();
      const newStatus = after.status === before.status ? undefined : after.status;
      if (newStatus && before.isInbox) throw inboxProtected();
      const completedAt = newStatus && (newStatus === 'done' ? now : null);
      await tx.update(projects).set({ ...patch, completedAt, updatedAt: now }).where(ownProject(user.id, id)).catch(areaMissing);
      if (labelIds) await setProjectLabels(tx, user.id, id, labelIds);
      if (newStatus === 'paused' || newStatus === 'done') await putAside(tx, user, id, now);
      if (newStatus === 'active') await planAgain(tx, user, id, now);
      return readProject(tx, user, id);
    });
  }

  delete(user: User, id: string): Promise<void> {
    return this.database.write(async (tx) => {
      const project = await tx.select({ isInbox: projects.isInbox }).from(projects).where(ownProject(user.id, id)).get();
      if (!project) throw notFound('Project');
      if (project.isInbox) throw inboxProtected();
      await tx.delete(projects).where(ownProject(user.id, id));
    });
  }

  addLessons(user: User, id: string, count: number): Promise<Project> {
    return this.database.write(async (tx) => {
      const project = await tx.select({ kind: projects.kind }).from(projects).where(ownProject(user.id, id)).get();
      if (!project) throw notFound('Project');
      if (project.kind !== 'course') throw new ApiException('NOT_A_COURSE', 'Only a course has lessons');
      await appendLessons(tx, user, id, count);
      return readProject(tx, user, id);
    });
  }
}

async function firstAreaId(tx: Tx, userId: string): Promise<string> {
  const area = await tx.select({ id: areas.id }).from(areas).where(eq(areas.userId, userId)).orderBy(...areaOrder).limit(1).get();
  if (!area) throw notFound('Area');
  return area.id;
}

/** What pausing and finishing have in common: the timer stops, and open work from today on leaves the calendar. */
async function putAside(tx: Tx, user: User, projectId: string, now: Date): Promise<void> {
  const inProject = and(eq(tasks.userId, user.id), eq(tasks.projectId, projectId));
  await closeRunning(tx, user.id, now, inArray(timeEntries.taskId, tx.select({ id: tasks.id }).from(tasks).where(inProject)));
  await tx
    .update(tasks)
    .set({ plannedDate: null, updatedAt: now })
    .where(and(inProject, isNull(tasks.completedAt), gte(tasks.plannedDate, todayIn(user.timeZone, now))));
}
