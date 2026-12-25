import { zonedInstant } from '@life/contract';
import { describe, expect, it } from 'vitest';
import { DayIndex } from '../core/time.js';
import { type CalendarRows, type PlanRow, summarizeDay, summarizeDays, weekProgress } from './days.js';

const cairo = 'Africa/Cairo';
const HOUR = 3600;
/** An instant from a Cairo date and clock time. */
const at = (date: string, time: string) => new Date(zonedInstant(date, time, cairo));
const days = (from: string, to = from) => new DayIndex(from, to, cairo);
const rows = (some: Partial<CalendarRows>): CalendarRows => ({ sessions: [], finished: [], plans: [], ...some });
const plan = (taskId: string, date: string, completedAt: Date | null = null): PlanRow => ({ taskId, date, completedAt });
const session = (startedAt: Date, endedAt: Date | null, taskId = 'a') => ({ taskId, startedAt, endedAt });
const later = at('2027-12-31', '12:00').getTime();

describe('tracked time', () => {
  it('splits a session at local midnight and makes both days active', () => {
    const work = rows({ sessions: [session(at('2027-01-05', '23:00'), at('2027-01-06', '01:30'))] });
    const [fifth, sixth, seventh] = summarizeDays(days('2027-01-05', '2027-01-07'), work, later);
    expect(fifth).toMatchObject({ state: 'active', trackedSeconds: HOUR });
    expect(sixth).toMatchObject({ state: 'active', trackedSeconds: 1.5 * HOUR });
    expect(seventh).toMatchObject({ state: 'rest', trackedSeconds: 0 });
  });

  it('gives nothing to the next day when a session ends at midnight sharp', () => {
    const work = rows({ sessions: [session(at('2027-01-05', '23:00'), at('2027-01-06', '00:00'))] });
    expect(summarizeDays(days('2027-01-05', '2027-01-06'), work, later).map((day) => day.state)).toEqual(['active', 'rest']);
  });

  it('counts the real 23 and 25 hours of the days when Cairo changes its clocks', () => {
    const wholeDay = (date: string, next: string) =>
      summarizeDays(days(date, next), rows({ sessions: [session(at(date, '00:00'), at(next, '00:00'))] }), later).map((day) => day.trackedSeconds);
    expect(wholeDay('2027-04-30', '2027-05-01')).toEqual([23 * HOUR, 0]);
    expect(wholeDay('2027-10-28', '2027-10-29')).toEqual([25 * HOUR, 0]);
  });

  it('counts the running session up to now, on every day it covers', () => {
    const work = rows({ sessions: [session(at('2027-01-05', '22:00'), null)] });
    const now = at('2027-01-06', '03:00').getTime();
    expect(summarizeDays(days('2027-01-05', '2027-01-07'), work, now).map((day) => [day.state, day.trackedSeconds])).toEqual([
      ['active', 2 * HOUR],
      ['active', 3 * HOUR],
      ['future', 0],
    ]);
  });

  it('adds up before rounding, so short sessions are not lost', () => {
    const start = at('2027-01-05', '10:00').getTime();
    const short = (n: number) => session(new Date(start + n * 1000), new Date(start + n * 1000 + 600));
    expect(summarizeDay(days('2027-01-05'), rows({ sessions: [short(0), short(1), short(2), short(3), short(4)] }), later).trackedSeconds).toBe(3);
  });
});

describe('day state', () => {
  const now = at('2027-01-06', '12:00').getTime();
  const states = (some: Partial<CalendarRows>) => summarizeDays(days('2027-01-05', '2027-01-07'), rows(some), now).map((day) => day.state);

  it('is rest, open and future when nothing is planned or done', () => expect(states({})).toEqual(['rest', 'open', 'future']));

  it('is missed only for a past day with a plan', () =>
    expect(states({ plans: [plan('a', '2027-01-05'), plan('b', '2027-01-06'), plan('c', '2027-01-07')] })).toEqual(['missed', 'open', 'future']));

  it('is active with a finished task and no session', () => {
    const finished = [{ taskId: 'a', completedAt: at('2027-01-05', '00:00') }, { taskId: 'b', completedAt: at('2027-01-06', '11:00') }];
    expect(states({ finished, plans: [plan('c', '2027-01-05')] })).toEqual(['active', 'active', 'future']);
  });
});

describe('planned tasks of a day', () => {
  const now = at('2027-01-10', '12:00').getTime();
  const fifth = (...plans: PlanRow[]) => summarizeDay(days('2027-01-05'), rows({ plans }), now);

  it('leaves out a task finished before the day began, so the day is rest', () => {
    expect(fifth(plan('a', '2027-01-05', at('2027-01-04', '23:59')))).toMatchObject({ plannedCount: 0, state: 'rest' });
  });

  it('keeps a task finished as the day began, or on a later day', () => {
    expect(fifth(plan('a', '2027-01-05', at('2027-01-05', '00:00')), plan('b', '2027-01-05', at('2027-01-07', '10:00')))).toMatchObject({ plannedCount: 2 });
  });

  it('counts a task once when it came back to a day it was postponed from', () => {
    expect(fifth(plan('a', '2027-01-05'), plan('a', '2027-01-05'))).toMatchObject({ plannedCount: 1, state: 'missed' });
  });
});

describe('planned and done in a week', () => {
  const week = days('2027-01-02', '2027-01-08');
  const progress = (...plans: PlanRow[]) => weekProgress(week, plans);

  it('counts a task postponed inside the week once', () => {
    expect(progress(plan('a', '2027-01-03'), plan('a', '2027-01-05', at('2027-01-05', '10:00')))).toEqual({ planned: 1, done: 1 });
  });

  it('counts a task finished in the week before its own day', () => {
    expect(progress(plan('a', '2027-01-07', at('2027-01-03', '10:00')))).toEqual({ planned: 1, done: 1 });
  });

  it('leaves out a task finished before the week began', () => {
    expect(progress(plan('a', '2027-01-03', at('2027-01-01', '23:59')))).toEqual({ planned: 0, done: 0 });
  });

  it('does not count a task finished after the week as done', () => {
    expect(progress(plan('a', '2027-01-03', at('2027-01-09', '00:00')))).toEqual({ planned: 1, done: 0 });
  });

  it('ignores plans of other weeks', () => {
    expect(progress(plan('a', '2027-01-01'), plan('b', '2027-01-09'))).toEqual({ planned: 0, done: 0 });
  });
});
