import { type AttentionItem, daysBetween, type LocalDate, localDate, type ProjectRef, type Task } from '@life/contract';

const LONG_SESSION_MS = 4 * 60 * 60_000;
export const STUCK_AFTER_POSTPONEMENTS = 3;
const MIN_PLANNED_IN_WEEK = 3;
const IDLE_DAYS = 10;
const MAX_ITEMS = 5;

export interface ProjectActivity {
  project: ProjectRef;
  createdAt: Date;
  startDate: LocalDate | null;
  lastSessionEnd: number | null;
  lastFinish: number | null;
}

export interface AttentionInput {
  now: number;
  timeZone: string;
  running: Task | null;
  /** Open tasks of active projects, postponed `STUCK_AFTER_POSTPONEMENTS` times or more. */
  postponed: Task[];
  lastWeek: { weekStart: LocalDate; planned: number; done: number };
  /** Active projects that have open tasks, without the inbox. */
  projects: ProjectActivity[];
}

export function attentionItems({ now, timeZone, running, postponed, lastWeek, projects }: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (running?.runningSince && now - Date.parse(running.runningSince) > LONG_SESSION_MS) items.push({ type: 'longRunning', task: running });
  for (const task of postponed.toSorted((a, b) => b.postponedCount - a.postponedCount)) {
    items.push({ type: 'postponed', task, count: task.postponedCount });
  }
  if (lastWeek.planned >= MIN_PLANNED_IN_WEEK && lastWeek.done * 2 < lastWeek.planned) items.push({ type: 'weekBehind', ...lastWeek });
  const today = localDate(now, timeZone);
  const idle = projects
    .map((activity) => ({ project: activity.project, days: idleDays(activity, today, timeZone) }))
    .filter(({ days }) => days >= IDLE_DAYS)
    .sort((a, b) => b.days - a.days);
  for (const item of idle) items.push({ type: 'idle', ...item });
  return items.slice(0, MAX_ITEMS);
}

/** Days since the latest sign of life; negative for a project that starts in the future. */
function idleDays({ createdAt, startDate, lastSessionEnd, lastFinish }: ProjectActivity, today: LocalDate, timeZone: string): number {
  const signs = [localDate(createdAt, timeZone)];
  if (startDate) signs.push(startDate);
  // A session that ended at midnight sharp was the day before.
  if (lastSessionEnd !== null) signs.push(localDate(lastSessionEnd - 1, timeZone));
  if (lastFinish !== null) signs.push(localDate(lastFinish, timeZone));
  return Math.min(...signs.map((date) => daysBetween(date, today)));
}
