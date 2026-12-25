import type { Repeat } from '@life/contract';
import type { taskRepeats } from '../db/schema.js';

/** How a rule is stored. */
type Rule = Pick<typeof taskRepeats.$inferSelect, 'weekdays' | 'monthDay'>;

export function toRepeat({ weekdays, monthDay }: Rule): Repeat | null {
  if (weekdays !== null) return { every: 'week', weekdays: [0, 1, 2, 3, 4, 5, 6].filter((day) => weekdays & (1 << day)) };
  return monthDay === null ? null : { every: 'month', day: monthDay };
}

export const toRule = (repeat: Repeat): Rule =>
  repeat.every === 'week'
    ? { weekdays: repeat.weekdays.reduce((bits, day) => bits | (1 << day), 0), monthDay: null }
    : { weekdays: null, monthDay: repeat.day };
