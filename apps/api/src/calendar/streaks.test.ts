import { addDays, type DayState, type DaySummary, zonedInstant } from '@life/contract';
import { describe, expect, it } from 'vitest';
import { streakBefore, yearStreaks } from './streaks.js';

const cairo = 'Africa/Cairo';
const at = (date: string, time: string) => zonedInstant(date, time, cairo);

describe('the streak alive when a day begins', () => {
  const start = at('2027-01-01', '00:00');

  it('is 0 when nothing ever happened', () => expect(streakBefore('2027-01-01', [{ from: null, to: start }], cairo)).toBe(0));

  it('is 0 when the day before was empty, however long the run before it', () => {
    expect(streakBefore('2027-01-01', [{ from: at('2026-12-30', '23:59'), to: start }], cairo)).toBe(0);
  });

  it('counts back to the first activity ever', () => {
    expect(streakBefore('2027-01-01', [{ from: null, to: at('2026-12-25', '09:00') }], cairo)).toBe(7);
  });

  it('is not broken by a long gap that leaves out no whole day', () => {
    const gaps = [
      { from: at('2026-12-30', '00:10'), to: at('2026-12-31', '23:50') },
      { from: null, to: at('2026-12-29', '09:00') },
    ];
    expect(streakBefore('2027-01-01', gaps, cairo)).toBe(3);
  });

  it('is broken by a day left out after a session that ended at midnight sharp', () => {
    const gaps = [{ from: at('2026-12-30', '00:00'), to: at('2026-12-31', '00:00') }, { from: null, to: at('2026-12-20', '09:00') }];
    expect(streakBefore('2027-01-01', gaps, cairo)).toBe(1);
  });
});

describe('streaks of a year', () => {
  const letters: Record<string, DayState> = { a: 'active', m: 'missed', r: 'rest', o: 'open', f: 'future' };
  const year = (pattern: string): DaySummary[] =>
    [...pattern].map((letter, i) => ({ date: addDays('2027-01-01', i), state: letters[letter] ?? 'rest', trackedSeconds: 0, doneCount: 0, plannedCount: 0 }));

  it.each([
    ['today is open: yesterday counts', 'aaoff', '2027-01-03', 0, 2, 2],
    ['today is active', 'aaaff', '2027-01-03', 0, 3, 3],
    ['a missed day breaks it', 'aamao', '2027-01-05', 0, 2, 1],
    ['a rest day breaks it', 'aaarao', '2027-01-06', 0, 3, 1],
    ['yesterday was empty', 'aarof', '2027-01-04', 0, 2, 0],
    ['1 January still open: the run of last year', 'offff', '2027-01-01', 5, 5, 5],
    ['3 January goes on with last year', 'aaoff', '2027-01-03', 5, 7, 7],
    ['last year is cut off by an empty 1 January', 'raoff', '2027-01-03', 5, 1, 1],
    ['a past year has no current streak', 'araaa', '2028-02-01', 4, 5, 0],
    ['a future year has none at all', 'fffff', '2026-06-01', 4, 0, 0],
  ])('%s', (_, pattern, today, before, longestStreak, currentStreak) => {
    expect(yearStreaks(year(pattern), today, before)).toEqual({ longestStreak, currentStreak });
  });
});
