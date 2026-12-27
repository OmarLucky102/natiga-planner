import { describe, expect, it } from 'vitest';
import { hear } from '@/app/testing';
import { play } from './sounds';
import { done, flip, hour, stick, tear, tickTimes } from './soundShapes';

const RATE = 8000;

describe('the shapes of the sounds', () => {
  it.each(Object.entries({ tear, stick, flip, done, hour }))('%s is as loud as the others at most, and ends without a click', (_, shape) => {
    const samples = shape(RATE);
    expect(samples.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1)).toBe(true);
    expect(Math.max(...samples.map(Math.abs))).toBeGreaterThan(0.8);
    expect(Math.abs(samples.at(-1) ?? 1)).toBeLessThan(0.01);
  });

  it('the hour ticks faster and faster', () => {
    const waits = tickTimes().map((time, index, all) => (all[index + 1] ?? NaN) - time).slice(0, -1);
    expect(waits.length).toBeGreaterThan(10);
    for (const [index, wait] of waits.slice(1).entries()) expect(wait).toBeLessThan(waits[index] ?? 0);
  });
});

it('is silent when sounds are off on this device', () => {
  const heard = hear();
  localStorage.setItem('sounds', 'off');
  play('done');
  expect(heard).toEqual([]);
  localStorage.setItem('sounds', 'on');
  play('done');
  expect(heard).toEqual(['done']);
});

it('does nothing in a browser without sound', () => {
  expect(() => play('tear')).not.toThrow();
});
