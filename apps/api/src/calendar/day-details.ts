import type { Day, DayTask, Task } from '@life/contract';
import type { DayIndex } from '../core/time.js';
import { type CalendarRows, plannedTasks, splitSession } from './days.js';

export interface ProjectProgress {
  projectId: string;
  totalTasks: number;
  doneTasks: number;
}

type Group = Day['groups'][number];

/** Splits the tasks of one day into what was worked on, by project, and what was only planned. */
export function dayDetails(
  day: DayIndex,
  rows: CalendarRows,
  tasks: Task[],
  progress: ProjectProgress[],
  now: number,
): Pick<Day, 'groups' | 'untouched'> {
  const finished = new Set(rows.finished.map((row) => row.taskId));
  const work = new Map<string, { trackedMs: number; sessions: DayTask['sessions'] }>();
  for (const session of rows.sessions) {
    for (const { start, end } of splitSession(day, session, now)) {
      const own = work.get(session.taskId) ?? { trackedMs: 0, sessions: [] };
      work.set(session.taskId, own);
      own.trackedMs += end - start;
      // A session that runs on past midnight has ended as far as this day is concerned.
      const running = !session.endedAt && now < day.span.end;
      own.sessions.push({ startedAt: new Date(start).toISOString(), endedAt: running ? null : new Date(end).toISOString() });
    }
  }

  const groups = new Map<string, { group: Group; trackedMs: number }>();
  const worked = tasks
    .filter((task) => work.has(task.id) || finished.has(task.id))
    .map((task) => ({ task, ...(work.get(task.id) ?? { trackedMs: 0, sessions: [] }) }))
    .sort((a, b) => b.trackedMs - a.trackedMs);
  for (const { task, trackedMs, sessions } of worked) {
    const { totalTasks = 0, doneTasks = 0 } = progress.find((row) => row.projectId === task.project.id) ?? {};
    const entry = groups.get(task.project.id) ?? { group: { project: { ...task.project, totalTasks, doneTasks }, trackedSeconds: 0, tasks: [] }, trackedMs: 0 };
    groups.set(task.project.id, entry);
    entry.trackedMs += trackedMs;
    entry.group.tasks.push({
      id: task.id, title: task.title, url: task.url, status: task.status,
      doneThatDay: finished.has(task.id), trackedSeconds: Math.floor(trackedMs / 1000), sessions,
    });
  }

  const planned = plannedTasks(rows.plans, day.span.start);
  return {
    groups: [...groups.values()].sort((a, b) => b.trackedMs - a.trackedMs).map(({ group, trackedMs }) => ({ ...group, trackedSeconds: Math.floor(trackedMs / 1000) })),
    untouched: tasks.filter((task) => planned.has(task.id) && !work.has(task.id) && !finished.has(task.id)),
  };
}
