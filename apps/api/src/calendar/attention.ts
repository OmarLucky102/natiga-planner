import { addDays, type AttentionItem, daysBetween, type LocalDate, localDate, type ProjectRef, type Task } from '@life/contract';
import type { MoneySigns } from '../money/money-signs.js';

const LONG_SESSION_MS = 4 * 60 * 60_000;
export const STUCK_AFTER_POSTPONEMENTS = 3;
const MIN_PLANNED_IN_WEEK = 3;
export const IDLE_DAYS = 10;
/** The last day that is near enough to say that something is due on it. */
export const dueSoon = (today: LocalDate): LocalDate => addDays(today, 7);
const MAX_ITEMS = 5;

export interface ProjectActivity {
  project: ProjectRef;
  createdAt: Date;
  startDate: LocalDate | null;
  dueDate: LocalDate | null;
  openTasks: number;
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
  /** Active projects that have open tasks or are due by `dueSoon`, without the inbox. */
  projects: ProjectActivity[];
  money: MoneySigns;
}

export function attentionItems({ now, timeZone, running, postponed, lastWeek, projects, money }: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (running?.runningSince && now - Date.parse(running.runningSince) > LONG_SESSION_MS) items.push({ type: 'longRunning', task: running });
  if (money.salaryMissing) items.push({ type: 'salary' });
  const today = localDate(now, timeZone);
  const due = projects.flatMap(({ project, startDate, dueDate, openTasks }) =>
    dueDate && dueDate <= dueSoon(today) && !(startDate && startDate > today) ? [{ project, dueDate, openTasks }] : [],
  );
  for (const item of due.sort((a, b) => daysBetween(b.dueDate, a.dueDate))) items.push({ type: 'due', ...item });
  for (const task of postponed.toSorted((a, b) => b.postponedCount - a.postponedCount)) {
    items.push({ type: 'postponed', task, count: task.postponedCount });
  }
  if (lastWeek.planned >= MIN_PLANNED_IN_WEEK && lastWeek.done * 2 < lastWeek.planned) items.push({ type: 'weekBehind', ...lastWeek });
  // One line about a project is enough, and its due date is the more urgent one.
  const named = new Set(due.map(({ project }) => project.id));
  const idle = projects
    .filter(({ project, openTasks }) => openTasks > 0 && !named.has(project.id))
    .map((activity) => ({ project: activity.project, days: idleDays(activity, today, timeZone) }))
    .filter(({ days }) => days >= IDLE_DAYS)
    .sort((a, b) => b.days - a.days);
  for (const item of idle) items.push({ type: 'idle', ...item });
  // Last: it can stay for the rest of the month, and must not push out what is new.
  if (money.limit) items.push({ type: 'limit', ...money.limit });
  return items.slice(0, MAX_ITEMS);
}

/** Something was done in it in the last days, so its next task is worth proposing. */
export function isMoving({ lastSessionEnd, lastFinish }: ProjectActivity, today: LocalDate, timeZone: string): boolean {
  const last = Math.max(lastSessionEnd ?? -Infinity, lastFinish ?? -Infinity);
  return Number.isFinite(last) && daysBetween(localDate(last, timeZone), today) < IDLE_DAYS;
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
