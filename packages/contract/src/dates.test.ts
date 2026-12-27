import { describe, expect, it } from 'vitest';
import {
  addDays, dateRange, dayLevel, dayOfYear, daysBetween, daysInYear, dayStart, localDate, localTime, nextRepeat, payMonth, repeatsOn, startOfWeek, todayIn, weekday, zonedInstant,
} from './dates.js';

describe('dates', () => {
  it('crosses months, years and leap days', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
  it('knows 1 January 2027 is a Friday', () => expect(weekday('2027-01-01')).toBe(5));
  it('starts the week on the chosen day', () => {
    expect(startOfWeek('2027-01-01', 6)).toBe('2026-12-26');
    expect(startOfWeek('2027-01-02', 6)).toBe('2027-01-02');
    expect(startOfWeek('2027-01-02', 0)).toBe('2026-12-27');
    expect(startOfWeek('2027-01-02', 1)).toBe('2026-12-28');
  });
  it('builds inclusive ranges', () => {
    expect(dateRange('2027-01-30', '2027-02-01')).toEqual(['2027-01-30', '2027-01-31', '2027-02-01']);
    expect(dateRange('2027-01-02', '2027-01-01')).toEqual([]);
  });
  it('counts days in a year', () => {
    expect(daysInYear(2027)).toBe(365);
    expect(daysInYear(2028)).toBe(366);
    expect(dayOfYear('2027-12-31')).toBe(365);
    expect(daysBetween('2027-01-01', '2026-12-25')).toBe(-7);
  });
  it('uses the user time zone for today', () => {
    const instant = new Date('2026-12-31T22:30:00Z');
    expect(todayIn('Africa/Cairo', instant)).toBe('2027-01-01');
    expect(todayIn('UTC', instant)).toBe('2026-12-31');
  });
  it('handles the days when Cairo changes its clocks', () => {
    const iso = (ms: number) => new Date(ms).toISOString();
    expect(iso(dayStart('2027-04-29', 'Africa/Cairo'))).toBe('2027-04-28T22:00:00.000Z');
    // 00:00 to 01:00 does not exist on 30 April: the day starts at 01:00.
    expect(iso(dayStart('2027-04-30', 'Africa/Cairo'))).toBe('2027-04-29T22:00:00.000Z');
    expect(iso(zonedInstant('2027-04-30', '00:30', 'Africa/Cairo'))).toBe('2027-04-29T22:00:00.000Z');
    expect(iso(dayStart('2027-05-01', 'Africa/Cairo'))).toBe('2027-04-30T21:00:00.000Z');
    // 23:00 to 24:00 happens twice on 28 October: the first one counts.
    expect(iso(zonedInstant('2027-10-28', '23:30', 'Africa/Cairo'))).toBe('2027-10-28T20:30:00.000Z');
    expect(iso(dayStart('2027-10-29', 'Africa/Cairo'))).toBe('2027-10-28T22:00:00.000Z');
  });
  it('agrees with itself on every hour of the year in several zones', () => {
    for (const zone of ['Africa/Cairo', 'America/New_York', 'Asia/Kolkata', 'Pacific/Auckland', 'America/St_Johns', 'UTC']) {
      for (const date of dateRange('2027-01-01', '2027-12-31')) {
        const start = dayStart(date, zone);
        expect(localDate(start, zone), `${zone} ${date}`).toBe(date);
        expect(localDate(start - 1, zone), `${zone} before ${date}`).toBe(addDays(date, -1));
        expect(localTime(zonedInstant(date, '13:45', zone), zone)).toBe('13:45');
      }
    }
  });
  it('repeats on chosen weekdays, or on a day of the month that a shorter month has on its last day', () => {
    const weekdays = { every: 'week' as const, weekdays: [0, 4] };
    expect(nextRepeat(weekdays, '2027-01-01')).toBe('2027-01-03');
    expect(nextRepeat(weekdays, '2027-01-03')).toBe('2027-01-07');
    const last = { every: 'month' as const, day: 31 };
    expect(nextRepeat(last, '2027-01-31')).toBe('2027-02-28');
    expect(nextRepeat(last, '2028-01-31')).toBe('2028-02-29');
    expect(nextRepeat(last, '2027-02-28')).toBe('2027-03-31');
    expect(repeatsOn({ every: 'month', day: 30 }, '2027-01-31')).toBe(false);
  });
  it('counts a money month from payday to the day before the next', () => {
    expect(payMonth(26, '2027-01-25')).toEqual({ start: '2026-12-26', end: '2027-01-25' });
    expect(payMonth(26, '2027-01-26')).toEqual({ start: '2027-01-26', end: '2027-02-25' });
    expect(payMonth(1, '2027-02-14')).toEqual({ start: '2027-02-01', end: '2027-02-28' });
    // The last day of a month that is too short.
    expect(payMonth(31, '2027-02-27')).toEqual({ start: '2027-01-31', end: '2027-02-27' });
    expect(payMonth(31, '2027-02-28')).toEqual({ start: '2027-02-28', end: '2027-03-30' });
    expect(payMonth(30, '2028-02-29')).toEqual({ start: '2028-02-29', end: '2028-03-29' });
  });
  it('puts every day in exactly one money month, for every payday', () => {
    for (let payDay = 1; payDay <= 31; payDay++) {
      let month = payMonth(payDay, '2027-01-15');
      for (let i = 0; i < 26; i++) {
        for (const date of [month.start, addDays(month.start, 14), month.end]) expect(payMonth(payDay, date), `${payDay}: ${date}`).toEqual(month);
        const next = payMonth(payDay, addDays(month.end, 1));
        expect(next.start).toBe(addDays(month.end, 1));
        month = next;
      }
    }
  });
  it('shades days by tracked hours', () => {
    expect([0, 1, 3600, 7200, 14400].map((s) => dayLevel(s, 0))).toEqual([0, 1, 2, 3, 4]);
    expect(dayLevel(0, 2)).toBe(1);
  });
});
