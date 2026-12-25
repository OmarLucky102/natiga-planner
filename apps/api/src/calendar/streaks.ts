import { type DaySummary, daysBetween, type LocalDate, localDate } from '@life/contract';

/** A stretch without any activity. `from` is where the last activity ended, or null before the very first one. */
export interface Gap {
  from: number | null;
  to: number;
}

/**
 * How many active days in a row end on the day before `date`. `gaps` come newest first and reach up to the
 * start of `date`. The run goes back to the first gap that leaves out a whole day.
 */
export function streakBefore(date: LocalDate, gaps: Gap[], timeZone: string): number {
  const breaks = ({ from, to }: Gap) => from === null || daysBetween(localDate(from - 1, timeZone), localDate(to, timeZone)) > 1;
  const gap = gaps.find(breaks);
  return gap ? daysBetween(localDate(gap.to, timeZone), date) : 0;
}

/** `days` is the whole year; `before` is the streak that was alive when it began. */
export function yearStreaks(days: DaySummary[], today: LocalDate, before: number): { longestStreak: number; currentStreak: number } {
  let run = before;
  let longest = 0;
  for (const { state } of days) {
    if (state === 'active') longest = Math.max(longest, ++run);
    else if (state === 'missed' || state === 'rest') run = 0;
  }
  // Today being open, and the days after it, leave the run as it was yesterday.
  const currentStreak = days.some((day) => day.date === today) ? run : 0;
  return { longestStreak: Math.max(longest, currentStreak), currentStreak };
}
