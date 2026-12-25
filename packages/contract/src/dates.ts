/**
 * Pure calendar math on `YYYY-MM-DD` strings. No time zone is involved except in
 * the functions that take one: `zonedInstant`, `dayStart`, `localDate`, `localTime`, `todayIn`.
 */
export type LocalDate = string;

const DAY_MS = 86_400_000;

function toUtc(date: LocalDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`; negative when `b` is earlier. */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday, same as `Date#getDay`. */
export function weekday(date: LocalDate): number {
  return new Date(toUtc(date)).getUTCDay();
}

export function startOfWeek(date: LocalDate, weekStart: number): LocalDate {
  return addDays(date, -((weekday(date) - weekStart + 7) % 7));
}

export function dateRange(from: LocalDate, to: LocalDate): LocalDate[] {
  const length = daysBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, length) }, (_, i) => addDays(from, i));
}

export function daysInYear(year: number): number {
  return daysBetween(`${year}-01-01`, `${year}-12-31`) + 1;
}

export function dayOfYear(date: LocalDate): number {
  return daysBetween(`${date.slice(0, 4)}-01-01`, date) + 1;
}

const wallClocks = new Map<string, Intl.DateTimeFormat>();

/** What a wall clock in `timeZone` shows at `instant`, written as if it were UTC. */
function wallClock(instant: number, timeZone: string): number {
  let format = wallClocks.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    wallClocks.set(timeZone, format);
  }
  const p: Record<string, number> = {};
  for (const { type, value } of format.formatToParts(instant)) p[type] = Number(value);
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) + (((instant % 1000) + 1000) % 1000);
}

/**
 * The instant when clocks in `timeZone` show `time` (`HH:mm`) on `date`. Where clocks go back and show it
 * twice, the first one. Where they jump over it, the moment of the jump: Cairo has no 00:00 on the last Friday of April.
 */
export function zonedInstant(date: LocalDate, time: string, timeZone: string): number {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  // Zone offsets around that moment; a change of clocks gives two different ones.
  const offsets = [-DAY_MS, DAY_MS].map((shift) => wallClock(wanted + shift, timeZone) - (wanted + shift));
  const candidates = offsets.map((offset) => wanted - offset).sort((a, b) => a - b);
  const exact = candidates.find((candidate) => wallClock(candidate, timeZone) === wanted);
  if (exact !== undefined) return exact;
  // Skipped time: find the jump between the two candidates.
  let [before, after] = [candidates[0]! - 1, candidates[1]!];
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (wallClock(middle, timeZone) < wanted) before = middle;
    else after = middle;
  }
  return after;
}

/** When `date` begins in `timeZone`. A day is `[dayStart(D), dayStart(D + 1))`, which can be 23 or 25 hours. */
export const dayStart = (date: LocalDate, timeZone: string): number => zonedInstant(date, '00:00', timeZone);

/** The day an instant falls on. */
export const localDate = (instant: Date | number, timeZone: string): LocalDate =>
  new Date(wallClock(Number(instant), timeZone)).toISOString().slice(0, 10);

/** The clock time of an instant as `HH:mm`, for time inputs. */
export const localTime = (instant: Date | number, timeZone: string): string =>
  new Date(wallClock(Number(instant), timeZone)).toISOString().slice(11, 16);

export const todayIn = (timeZone: string, now: Date | number = Date.now()): LocalDate => localDate(now, timeZone);

/** 0 = Sunday … 6 = Saturday. A month without the day, such as 31, has it on its last day. */
export type Repeat = { every: 'week'; weekdays: number[] } | { every: 'month'; day: number };

export function repeatsOn(repeat: Repeat, date: LocalDate): boolean {
  if (repeat.every === 'week') return repeat.weekdays.includes(weekday(date));
  const day = Number(date.slice(8));
  return day === repeat.day || (day < repeat.day && addDays(date, 1).endsWith('-01'));
}

/** The first day after `date` that the rule names. */
export function nextRepeat(repeat: Repeat, date: LocalDate): LocalDate {
  let next = addDays(date, 1);
  while (!repeatsOn(repeat, next)) next = addDays(next, 1);
  return next;
}

/** The days from one payday to the day before the next. `end` is included. */
export function payMonth(payDay: number, date: LocalDate): { start: LocalDate; end: LocalDate } {
  const rule: Repeat = { every: 'month', day: payDay };
  let start = date;
  while (!repeatsOn(rule, start)) start = addDays(start, -1);
  return { start, end: addDays(nextRepeat(rule, start), -1) };
}

export type DayLevel = 0 | 1 | 2 | 3 | 4;

/** Shade of a day in the year grid. A day with finished work but no tracked time is 1. */
export function dayLevel(trackedSeconds: number, doneCount: number): DayLevel {
  const hours = trackedSeconds / 3600;
  if (hours >= 4) return 4;
  if (hours >= 2) return 3;
  if (hours >= 1) return 2;
  return trackedSeconds > 0 || doneCount > 0 ? 1 : 0;
}
