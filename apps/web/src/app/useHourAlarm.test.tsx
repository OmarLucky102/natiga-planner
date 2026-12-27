import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Task } from '@life/contract';
import { aTask, hear, renderScreen } from './testing';
import { useHourAlarm } from './useHourAlarm';

const MINUTE = 60_000;
const NOW = new Date('2027-01-05T10:00:00Z');
const running = (minutes: number, parts: Partial<Task> = {}) =>
  aTask({ title: 'مذاكرة', status: 'running', runningSince: new Date(NOW.getTime() - minutes * MINUTE).toISOString(), ...parts });
const passed = () => screen.queryByText(/بقالك ساعة شغّال على/);
const wait = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * MINUTE));

function Alarm({ task }: { task: Task | undefined }) {
  useHourAlarm(task);
  return null;
}

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

it('rings once when the task has run for an hour', async () => {
  const heard = hear();
  renderScreen(<Alarm task={running(58)} />);
  await wait(1);
  expect(heard).toEqual([]);
  await wait(1);
  expect(heard).toEqual(['hour']);
  expect(passed()).toHaveTextContent('مذاكرة');
  await wait(120);
  expect(heard).toEqual(['hour']);
});

it('says nothing about an hour that passed before the app was opened, or when nothing runs', async () => {
  const heard = hear();
  renderScreen(<><Alarm task={running(61)} /><Alarm task={undefined} /></>);
  await wait(120);
  expect(heard).toEqual([]);
});

it('says nothing when the device slept through the moment', async () => {
  const heard = hear();
  renderScreen(<Alarm task={running(59)} />);
  // The clock went on, and the timer did not.
  vi.setSystemTime(NOW.getTime() + 3 * 60 * MINUTE);
  await wait(1);
  expect(heard).toEqual([]);
  expect(passed()).toBeNull();
});
