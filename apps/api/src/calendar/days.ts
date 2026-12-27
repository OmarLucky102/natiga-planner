import { type DayScore, type DayState, type DaySummary, type LocalDate, localDate } from '@life/contract';
import type { DayIndex } from '../core/time.js';

export interface SessionRow {
  taskId: string;
  startedAt: Date;
  /** Null for the running session, which counts up to now. */
  endedAt: Date | null;
}
export interface FinishedRow {
  taskId: string;
  completedAt: Date;
}
/** A day a task was planned for: its `planned_date`, or a day it was postponed from. */
export interface PlanRow {
  taskId: string;
  date: LocalDate;
  completedAt: Date | null;
}
/** What the calendar is computed from. Rows outside the days in question do no harm. */
export interface CalendarRows {
  sessions: SessionRow[];
  finished: FinishedRow[];
  plans: PlanRow[];
}

export function summarizeDays(index: DayIndex, rows: CalendarRows, now: number): DaySummary[] {
  const trackedMs = new Map<LocalDate, number>();
  const doneCounts = new Map<LocalDate, number>();
  const plans = new Map<LocalDate, PlanRow[]>();
  for (const session of rows.sessions) {
    for (const { date, start, end } of splitSession(index, session, now)) trackedMs.set(date, (trackedMs.get(date) ?? 0) + end - start);
  }
  for (const { completedAt } of rows.finished) {
    const date = index.dateOf(completedAt);
    if (date) doneCounts.set(date, (doneCounts.get(date) ?? 0) + 1);
  }
  for (const plan of rows.plans) {
    const sameDay = plans.get(plan.date);
    if (sameDay) sameDay.push(plan);
    else plans.set(plan.date, [plan]);
  }

  const today = localDate(now, index.timeZone);
  return index.days.map(({ date, span }) => {
    const tracked = trackedMs.get(date) ?? 0;
    const doneCount = doneCounts.get(date) ?? 0;
    const plannedCount = plannedTasks(plans.get(date) ?? [], span.start).size;
    const state = dayState({ date, today, worked: tracked > 0 || doneCount > 0, planned: plannedCount > 0 });
    return { date, state, trackedSeconds: Math.floor(tracked / 1000), doneCount, plannedCount };
  });
}

export function summarizeDay(day: DayIndex, rows: CalendarRows, now: number): DaySummary {
  const [summary] = summarizeDays(day, rows, now);
  if (!summary) throw new Error('A DayIndex of one day has no day');
  return summary;
}

export const splitSession = (index: DayIndex, session: SessionRow, now: number) =>
  index.split({ start: session.startedAt.getTime(), end: session.endedAt?.getTime() ?? now });

/** Adds up before rounding, so it can be a few seconds more than the sum of the days. */
export function trackedSeconds(index: DayIndex, sessions: SessionRow[], now: number): number {
  const parts = sessions.flatMap((session) => splitSession(index, session, now));
  return Math.floor(parts.reduce((total, { start, end }) => total + end - start, 0) / 1000);
}

/** The distinct tasks of these plans by id, leaving out those finished before `start`. */
export function plannedTasks(plans: PlanRow[], start: number): Map<string, PlanRow> {
  return new Map(plans.filter((plan) => !plan.completedAt || plan.completedAt.getTime() >= start).map((plan) => [plan.taskId, plan]));
}

/** A task finished early, on a day before its own but within the week, is planned and done here, though its day no longer counts it. */
export function weekProgress(week: DayIndex, plans: PlanRow[]): { planned: number; done: number } {
  const dates = new Set(week.days.map((day) => day.date));
  const planned = [...plannedTasks(plans.filter((plan) => dates.has(plan.date)), week.span.start).values()];
  return { planned: planned.length, done: planned.filter((plan) => plan.completedAt && plan.completedAt.getTime() < week.span.end).length };
}

/** How each day went by its own plan: only days on which something was planned or finished. */
export function dayScores(index: DayIndex, rows: CalendarRows): Map<LocalDate, DayScore> {
  return new Map(
    index.days.flatMap(({ date, span }) => {
      const planned = plannedTasks(rows.plans.filter((plan) => plan.date === date), span.start);
      const done = [...planned.values()].filter(({ completedAt }) => completedAt && completedAt.getTime() < span.end).length;
      const extra = rows.finished.filter(({ taskId, completedAt }) => index.dateOf(completedAt) === date && !planned.has(taskId)).length;
      return planned.size + extra > 0 ? [[date, { planned: planned.size, done, extra }] as const] : [];
    }),
  );
}

function dayState({ date, today, worked, planned }: { date: LocalDate; today: LocalDate; worked: boolean; planned: boolean }): DayState {
  if (date > today) return 'future';
  if (worked) return 'active';
  if (date === today) return 'open';
  return planned ? 'missed' : 'rest';
}
