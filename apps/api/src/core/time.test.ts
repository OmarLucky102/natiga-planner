import { describe, expect, it } from 'vitest';
import { dayStart } from '@life/contract';
import { DayIndex } from './time.js';

const HOUR = 3_600_000;
const cairo = 'Africa/Cairo';

describe('time', () => {
  it('knows days that are 23 and 25 hours long', () => {
    // Cairo skips 00:00-01:00 on the last Friday of April and repeats 23:00-24:00 on the last Thursday of October.
    const spring = new DayIndex('2027-04-30', '2027-04-30', cairo).span;
    const autumn = new DayIndex('2027-10-28', '2027-10-28', cairo).span;
    expect((spring.end - spring.start) / HOUR).toBe(23);
    expect((autumn.end - autumn.start) / HOUR).toBe(25);
  });

  it('splits a session at local midnight', () => {
    const index = new DayIndex('2027-01-01', '2027-01-03', cairo);
    const parts = index.split({ start: Date.parse('2027-01-01T21:00:00Z'), end: Date.parse('2027-01-01T23:30:00Z') });
    expect(parts.map((p) => [p.date, (p.end - p.start) / HOUR])).toEqual([['2027-01-01', 1], ['2027-01-02', 1.5]]);
  });

  it('drops what is outside the range', () => {
    const index = new DayIndex('2027-01-02', '2027-01-02', cairo);
    const start = dayStart('2027-01-02', cairo);
    expect(index.split({ start: start - 5 * HOUR, end: start })).toEqual([]);
    expect(index.split({ start: start - HOUR, end: start + 40 * HOUR })).toEqual([{ date: '2027-01-02', start, end: start + 24 * HOUR }]);
    expect(index.dateOf(start - 1)).toBeUndefined();
    expect(index.dateOf(start)).toBe('2027-01-02');
  });
});
