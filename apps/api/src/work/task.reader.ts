import type { Task, TaskStatus } from '@life/contract';
import { and, asc, eq, type SQL, sql } from 'drizzle-orm';
import type { Reader } from '../core/database.js';
import { notFound } from '../core/errors.js';
import { areas, projects, tasks, taskPostponements, taskRepeats, timeEntries } from '../db/schema.js';
import { labelsOfTask, toLabels } from './labels.js';
import { toRepeat } from './repeat-rule.js';

export const ownTask = (userId: string, id: string) => and(eq(tasks.userId, userId), eq(tasks.id, id));

const ofTask = (table: typeof timeEntries | typeof taskPostponements) =>
  sql`${table.userId} = ${tasks.userId} and ${table.taskId} = ${tasks.id}`;

const columns = {
  id: tasks.id,
  title: tasks.title,
  url: tasks.url,
  note: tasks.note,
  plannedDate: tasks.plannedDate,
  plannedTime: tasks.plannedTime,
  plannedMinutes: tasks.plannedMinutes,
  position: tasks.position,
  priority: tasks.priority,
  labels: labelsOfTask,
  weekdays: taskRepeats.weekdays,
  monthDay: taskRepeats.monthDay,
  completedAt: tasks.completedAt,
  projectId: projects.id,
  projectName: projects.name,
  projectKind: projects.kind,
  isInbox: projects.isInbox,
  color: areas.color,
  trackedMs: sql<number>`(select coalesce(sum(${timeEntries.endedAt} - ${timeEntries.startedAt}), 0) from ${timeEntries} where ${ofTask(timeEntries)} and ${timeEntries.endedAt} is not null)`,
  closedSessions: sql<number>`(select count(*) from ${timeEntries} where ${ofTask(timeEntries)} and ${timeEntries.endedAt} is not null)`,
  runningSince: sql<number | null>`(select ${timeEntries.startedAt} from ${timeEntries} where ${ofTask(timeEntries)} and ${timeEntries.endedAt} is null)`,
  postponedCount: sql<number>`(select count(*) from ${taskPostponements} where ${ofTask(taskPostponements)})`,
};

const byProject = [asc(projects.createdAt), asc(projects.id), asc(tasks.position), asc(tasks.id)];

/**
 * How the tasks of one day come: in the order they were put in, if any. Around those, the important ones that have no
 * place yet come first, and the ones that can wait last.
 */
export const inDayOrder = [
  sql`case when ${tasks.dayOrder} is not null then 1 when ${tasks.priority} = 'high' then 0 when ${tasks.priority} = 'normal' then 2 else 3 end`,
  asc(tasks.dayOrder),
  ...byProject,
];

/** Reads tasks in the shape the API returns, in one query. `where` may use tasks, projects, areas and taskRepeats. */
export async function readTasks(
  reader: Reader,
  userId: string,
  where?: SQL,
  options: { orderBy?: SQL[]; limit?: number } = {},
): Promise<Task[]> {
  const query = reader
    .select(columns)
    .from(tasks)
    .innerJoin(projects, and(eq(projects.userId, tasks.userId), eq(projects.id, tasks.projectId)))
    .innerJoin(areas, and(eq(areas.userId, projects.userId), eq(areas.id, projects.areaId)))
    .leftJoin(taskRepeats, and(eq(taskRepeats.userId, tasks.userId), eq(taskRepeats.taskId, tasks.id)))
    .where(and(eq(tasks.userId, userId), where))
    .orderBy(...(options.orderBy ?? byProject));
  const rows = await (options.limit === undefined ? query : query.limit(options.limit));
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    url: row.url,
    hasNote: Boolean(row.note),
    project: { id: row.projectId, name: row.projectName, kind: row.projectKind, isInbox: row.isInbox, color: row.color },
    plannedDate: row.plannedDate,
    plannedTime: row.plannedTime,
    plannedMinutes: row.plannedMinutes,
    position: row.position,
    priority: row.priority,
    labels: toLabels(row.labels),
    repeat: toRepeat(row),
    status: statusOf(row),
    completedAt: row.completedAt?.toISOString() ?? null,
    trackedSeconds: Math.floor(row.trackedMs / 1000),
    runningSince: row.runningSince === null ? null : new Date(row.runningSince).toISOString(),
    postponedCount: row.postponedCount,
  }));
}

export async function readTask(reader: Reader, userId: string, id: string): Promise<Task> {
  const [task] = await readTasks(reader, userId, eq(tasks.id, id));
  if (!task) throw notFound('Task');
  return task;
}

export function statusOf(row: { completedAt: Date | null; runningSince: number | null; closedSessions: number }): TaskStatus {
  if (row.completedAt) return 'done';
  if (row.runningSince !== null) return 'running';
  return row.closedSessions > 0 ? 'started' : 'todo';
}
