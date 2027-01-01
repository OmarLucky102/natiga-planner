import { z } from 'zod';
import { zId, zInstant, zLocalDate } from './common.js';
import { zProjectKind, zProjectRef, zTask, zTaskStatus } from './work.js';

/**
 * active  — a session or a finished task that day
 * missed  — past, a task was planned and still open when the day began, and nothing was done
 * rest    — past, nothing planned, nothing done
 * open    — today, nothing done yet
 * future  — after today
 */
export const zDayState = z.enum(['active', 'missed', 'rest', 'open', 'future']);
export type DayState = z.infer<typeof zDayState>;

export const zDaySummary = z.object({
  date: zLocalDate,
  state: zDayState,
  /** Includes the running session up to now. Sessions over midnight are split between days. */
  trackedSeconds: z.number().int(),
  doneCount: z.number().int(),
  /** Tasks planned for that day and not finished before it, including ones later moved away from it. */
  plannedCount: z.number().int(),
});
export type DaySummary = z.infer<typeof zDaySummary>;

export const zDateParams = z.object({ date: zLocalDate });
export const zYearParams = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
export const zYearQuery = z.object({ kind: zProjectKind.optional(), projectId: zId.optional(), areaId: zId.optional() });

export const zYear = z.object({
  year: z.number().int(),
  today: zLocalDate,
  /** Every day of the year, in order. */
  days: z.array(zDaySummary),
  totals: z.object({
    trackedSeconds: z.number().int(),
    doneCount: z.number().int(),
    activeDays: z.number().int(),
    missedDays: z.number().int(),
    /** The longest run of active days that ends in this year, counting its days before 1 January. */
    longestStreak: z.number().int(),
    /** Counts back from today, or from yesterday while today is still open, across 1 January. 0 outside the current year. */
    currentStreak: z.number().int(),
  }),
});
export type Year = z.infer<typeof zYear>;

export const zDayTask = z.object({
  id: zId,
  title: z.string(),
  url: z.string().nullable(),
  status: zTaskStatus,
  doneThatDay: z.boolean(),
  trackedSeconds: z.number().int(),
  /** Clipped to this day; `endedAt` is null only for the running session. */
  sessions: z.array(z.object({ startedAt: zInstant, endedAt: zInstant.nullable() })),
});
export type DayTask = z.infer<typeof zDayTask>;

export const zDay = zDaySummary.extend({
  /** What was worked on, most time first. */
  groups: z.array(
    z.object({
      project: zProjectRef.extend({ totalTasks: z.number().int(), doneTasks: z.number().int() }),
      trackedSeconds: z.number().int(),
      tasks: z.array(zDayTask),
    }),
  ),
  /**
   * Counted in `plannedCount` but neither worked on nor finished that day. `task.plannedDate` says where it is
   * now: the same day, another day, or null for off the calendar.
   */
  untouched: z.array(zTask),
  /** What was written about the day on the paper of its week. */
  note: z.string().nullable(),
});
export type Day = z.infer<typeof zDay>;

export const zAttentionItem = z.discriminatedUnion('type', [
  z.object({ type: z.literal('longRunning'), task: zTask }),
  /** Due within a week, today, or already late. `openTasks` can be 0: nothing is left to do, or nothing was written down. */
  z.object({ type: z.literal('due'), project: zProjectRef, dueDate: zLocalDate, openTasks: z.number().int() }),
  z.object({ type: z.literal('postponed'), task: zTask, count: z.number().int() }),
  z.object({ type: z.literal('idle'), project: zProjectRef, days: z.number().int() }),
  /** Payday has been, and the salary is not written down. */
  z.object({ type: z.literal('salary') }),
  z.object({ type: z.literal('weekBehind'), weekStart: zLocalDate, planned: z.number().int(), done: z.number().int() }),
  /** A category at 80% of its monthly limit or more. In hundredths, as in Money. */
  z.object({ type: z.literal('limit'), name: z.string(), spent: z.number().int(), monthlyLimit: z.number().int() }),
]);
export type AttentionItem = z.infer<typeof zAttentionItem>;

/**
 * A task without a day that could be done today, and why this one:
 * started   — worked on, and not finished
 * important — high priority
 * next      — the next one of a project or course that is moving, when none of its tasks has a day
 */
export const zSuggestion = z.object({ task: zTask, reason: z.enum(['started', 'important', 'next']) });
export type Suggestion = z.infer<typeof zSuggestion>;

export const zToday = z.object({
  date: zLocalDate,
  summary: zDaySummary,
  running: zTask.nullable(),
  /** `plannedDate` is today, or worked on or finished today. Includes the running task. Tasks moved off today are not listed. */
  tasks: z.array(zTask),
  /** Open tasks of active projects planned for an earlier day and not worked on today, oldest first. Never repeats `tasks`. */
  overdue: z.array(zTask),
  attention: z.array(zAttentionItem),
  /** At most 3, which together still fit in today. None while there are late tasks. */
  suggestions: z.array(zSuggestion),
});
export type Today = z.infer<typeof zToday>;

/** A day on which a repeating task will be planned again once it is finished. `id` is the task as it is now. */
export const zExpectedTask = zTask.pick({ id: true, title: true, project: true, priority: true, plannedMinutes: true });
export type ExpectedTask = z.infer<typeof zExpectedTask>;

export const zWeek = z.object({
  start: zLocalDate,
  end: zLocalDate,
  today: zLocalDate,
  /** Seven days in order. `tasks`: `plannedDate` is that day, or finished that day with no `plannedDate` inside this week. */
  days: z.array(zDaySummary.extend({ tasks: z.array(zTask), expected: z.array(zExpectedTask) })),
  totals: z.object({
    trackedSeconds: z.number().int(),
    /** Distinct tasks counted as planned on any day of this week. */
    planned: z.number().int(),
    /** Of those, finished by the end of this week. */
    done: z.number().int(),
  }),
});
export type Week = z.infer<typeof zWeek>;
