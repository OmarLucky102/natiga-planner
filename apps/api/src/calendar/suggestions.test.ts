import { randomUUID } from 'node:crypto';
import type { Task } from '@life/contract';
import { describe, expect, it } from 'vitest';
import { suggestTasks, type SuggestionInput } from './suggestions.js';

const HOUR = 3600;
const ref = (name: string, isInbox = false) => ({ id: randomUUID(), name, kind: 'project' as const, isInbox, color: 'blue' as const });
const inbox = ref('Inbox', true);
const task = (title: string, changes: Partial<Task> = {}): Task => ({
  id: randomUUID(), title, url: null, hasNote: false, project: inbox, plannedDate: null, plannedTime: null, plannedMinutes: 60, position: 1, priority: 'normal',
  labels: [], repeat: null, status: 'todo', completedAt: null, trackedSeconds: 0, runningSince: null, postponedCount: 0, ...changes,
});
const suggest = (some: Partial<SuggestionInput>) =>
  suggestTasks({ waiting: [], planned: [], hasLate: false, attention: [], workedSeconds: 0, dayMinutes: 300, secondsLeft: 12 * HOUR, ...some })
    .map(({ task: { title }, reason }) => [title, reason]);

describe('suggestions', () => {
  it('put what was started first, then what is important, then what comes next, and stop at 3', () => {
    const waiting = [
      task('Next', { project: ref('A') }), task('High', { priority: 'high' }), task('Next too', { project: ref('B') }),
      task('Begun', { status: 'started', trackedSeconds: 600, priority: 'high' }),
    ];
    expect(suggest({ waiting })).toEqual([['Begun', 'started'], ['High', 'important'], ['Next', 'next']]);
  });

  it('name one task of a project, but any of the inbox', () => {
    const project = ref('A');
    const waiting = [task('1', { project }), task('2', { project }), task('3'), task('4')];
    expect(suggest({ waiting }).map(([title]) => title)).toEqual(['1', '3', '4']);
  });

  it('fit together in what is left of the day', () => {
    const waiting = [task('Too long', { plannedMinutes: 121 }), task('Fits', { plannedMinutes: 90 }), task('No estimate', { plannedMinutes: null })];
    const names = (some: Partial<SuggestionInput>) => suggest({ waiting, ...some }).map(([title]) => title);
    // Five hours: one worked, two planned, two left.
    const planned = [task('Planned', { plannedMinutes: 180, trackedSeconds: HOUR })];
    expect(names({ planned, workedSeconds: HOUR })).toEqual(['Fits', 'No estimate']);
    expect(names({ planned, workedSeconds: HOUR + 1 })).toEqual(['Fits']);
    expect(names({ workedSeconds: 5 * HOUR })).toEqual([]);
    // Without a limit, still only until midnight.
    expect(names({ dayMinutes: null })).toHaveLength(3);
    expect(names({ dayMinutes: null, secondsLeft: HOUR })).toEqual(['No estimate']);
  });

  it('wait for the late tasks', () => expect(suggest({ waiting: [task('A')], hasLate: true })).toEqual([]));

  it('leave out what is already named above them', () => {
    const [stuck, due] = [task('Stuck'), task('Due', { project: ref('A') })];
    const attention = [
      { type: 'postponed' as const, task: stuck, count: 3 },
      { type: 'due' as const, project: due.project, dueDate: '2027-01-05', openTasks: 1 },
      { type: 'salary' as const },
    ];
    expect(suggest({ waiting: [stuck, due, task('Other')], attention })).toEqual([['Other', 'next']]);
  });
});
