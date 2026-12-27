import { z } from 'zod';
import { zId, zLocalDate, zNote, zTitle } from './common.js';

/** Glasses of water on the page of a day. */
export const GLASSES = 8;
export const MAX_GOAL_STEPS = 12;
export const MAX_GOALS_IN_WEEK = 30;

export const zGoalKind = z.enum(['exercise', 'care', 'challenge']);
export type GoalKind = z.infer<typeof zGoalKind>;

const zSteps = z.number().int().min(1).max(MAX_GOAL_STEPS);

/** Something to do a number of times in a week, or no more than that: «7 hours of reading», «10 hours of phone at most». */
export const zWeekGoal = z.object({
  id: zId,
  kind: zGoalKind,
  title: z.string(),
  target: z.number().int(),
  /** From 0 to `target`, or one more when `target` is a limit that was passed. */
  done: z.number().int(),
  /** The target is a limit: the fewer the better. */
  atMost: z.boolean(),
});
export type WeekGoal = z.infer<typeof zWeekGoal>;

export const zCreateGoal = z.object({ kind: zGoalKind, title: zTitle, target: zSteps.default(1), atMost: z.boolean().default(false) });
/** `done` above the most it can be counts as the most. */
export const zUpdateGoal = z.object({ title: zTitle, target: zSteps, done: z.number().int().min(0).max(MAX_GOAL_STEPS + 1), atMost: z.boolean() }).partial();

const texts = { gratitude: zNote.nullable(), good: zNote.nullable(), bad: zNote.nullable(), lessons: zNote.nullable() };
export const zSaveSheet = z.object(texts).partial();
export type SheetText = keyof typeof texts;

export const zSaveDayPage = z.object({ water: z.number().int().min(0).max(GLASSES), note: zNote.nullable() }).partial();

/** `done` of the `planned` tasks were finished by the end of the day, and `extra` others that were not planned for it. */
export const zDayScore = z.object({ planned: z.number().int(), done: z.number().int(), extra: z.number().int() });
export type DayScore = z.infer<typeof zDayScore>;

/** What is written on the paper of a week, beside the tasks, which `week` has. */
export const zWeekSheet = z.object({
  start: zLocalDate,
  days: z.array(z.object({
    date: zLocalDate,
    /** Null for a day to come, and for one with nothing planned or finished. */
    score: zDayScore.nullable(),
    water: z.number().int(),
    note: z.string().nullable(),
  })),
  goals: z.array(zWeekGoal),
  gratitude: z.string().nullable(),
  good: z.string().nullable(),
  bad: z.string().nullable(),
  lessons: z.string().nullable(),
  /** The week before: what was learned in it, and how many goals it had. */
  before: z.object({ lessons: z.string().nullable(), goals: z.number().int() }),
});
export type WeekSheet = z.infer<typeof zWeekSheet>;
