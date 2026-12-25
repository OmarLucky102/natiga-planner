import { localDate, type Project, type User } from '@life/contract';
import { and, asc, eq, type SQL, sql } from 'drizzle-orm';
import type { Reader } from '../core/database.js';
import { notFound } from '../core/errors.js';
import { areas, projects, tasks, timeEntries } from '../db/schema.js';
import { labelsOfProject, toLabels } from './labels.js';

export const ownProject = (userId: string, id: string) => and(eq(projects.userId, userId), eq(projects.id, id));

const itsTasks = sql`${tasks} where ${tasks.userId} = ${projects.userId} and ${tasks.projectId} = ${projects.id}`;
// A cross join fixes the order: from the project's tasks to their sessions, never through all the user's sessions.
const itsSessions = sql`${tasks} cross join ${timeEntries} on ${tasks.userId} = ${timeEntries.userId} and ${tasks.id} = ${timeEntries.taskId}
  where ${tasks.userId} = ${projects.userId} and ${tasks.projectId} = ${projects.id}`;

/** Reads projects with their progress in the shape the API returns, in one query, oldest first. */
export async function readProjects(reader: Reader, user: User, where?: SQL): Promise<Project[]> {
  const rows = await reader
    .select({
      id: projects.id,
      name: projects.name,
      kind: projects.kind,
      isInbox: projects.isInbox,
      status: projects.status,
      note: projects.note,
      url: projects.url,
      startDate: projects.startDate,
      dueDate: projects.dueDate,
      completedAt: projects.completedAt,
      createdAt: projects.createdAt,
      area: { id: areas.id, name: areas.name, color: areas.color },
      labels: labelsOfProject,
      totalTasks: sql<number>`(select count(*) from ${itsTasks})`,
      doneTasks: sql<number>`(select count(${tasks.completedAt}) from ${itsTasks})`,
      lastFinishedAt: sql<number | null>`(select max(${tasks.completedAt}) from ${itsTasks})`,
      trackedMs: sql<number>`(select coalesce(sum(${timeEntries.endedAt} - ${timeEntries.startedAt}), 0) from ${itsSessions})`,
      // Less one millisecond: a session that ended exactly at midnight belongs to the day before.
      lastWorkedAt: sql<number | null>`(select max(coalesce(${timeEntries.endedAt} - 1, ${Date.now()})) from ${itsSessions}
        and (${timeEntries.endedAt} is null or ${timeEntries.endedAt} > ${timeEntries.startedAt}))`,
    })
    .from(projects)
    .innerJoin(areas, and(eq(areas.userId, projects.userId), eq(areas.id, projects.areaId)))
    .where(and(eq(projects.userId, user.id), where))
    .orderBy(asc(projects.createdAt), asc(projects.id));
  return rows.map(({ lastFinishedAt, lastWorkedAt, trackedMs, completedAt, createdAt, ...row }) => {
    const lastActivityAt = Math.max(lastFinishedAt ?? -Infinity, lastWorkedAt ?? -Infinity);
    return {
      ...row,
      color: row.area.color,
      labels: toLabels(row.labels),
      completedAt: completedAt?.toISOString() ?? null,
      createdAt: createdAt.toISOString(),
      trackedSeconds: Math.floor(trackedMs / 1000),
      lastActivityDate: Number.isFinite(lastActivityAt) ? localDate(lastActivityAt, user.timeZone) : null,
    };
  });
}

export async function readProject(reader: Reader, user: User, id: string): Promise<Project> {
  const [project] = await readProjects(reader, user, eq(projects.id, id));
  if (!project) throw notFound('Project');
  return project;
}
