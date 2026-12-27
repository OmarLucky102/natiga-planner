import { randomUUID } from 'node:crypto';
import { type Task, zonedInstant } from '@life/contract';
import { describe, expect, it } from 'vitest';
import { attentionItems, type AttentionInput, type ProjectActivity } from './attention.js';

const cairo = 'Africa/Cairo';
const at = (date: string, time = '10:00') => zonedInstant(date, time, cairo);
const now = at('2027-02-20', '12:00');
const HOUR = 3_600_000;

const ref = (name: string) => ({ id: randomUUID(), name, kind: 'project' as const, isInbox: false, color: 'blue' as const });
const task = (title: string, changes: Partial<Task> = {}): Task => ({
  id: randomUUID(), title, url: null, hasNote: false, project: ref('Home'), plannedDate: null, plannedTime: null, plannedMinutes: null, position: 1,
  status: 'todo', completedAt: null, trackedSeconds: 0, runningSince: null, postponedCount: 0, ...changes,
});
const runningFor = (ms: number) => task('Long', { status: 'running', runningSince: new Date(now - ms).toISOString() });
const project = (name: string, changes: Partial<ProjectActivity> = {}): ProjectActivity => ({
  project: ref(name), createdAt: new Date(at('2027-01-01')), startDate: null, dueDate: null, openTasks: 1, lastSessionEnd: null, lastFinish: null, ...changes,
});
const attention = (some: Partial<AttentionInput>) =>
  attentionItems({
    now, timeZone: cairo, running: null, postponed: [], lastWeek: { weekStart: '2027-02-06', planned: 0, done: 0 }, projects: [],
    money: { salaryMissing: false, limit: null }, ...some,
  });
const idleDays = (activity: Partial<ProjectActivity>) => attention({ projects: [project('P', activity)] }).map((item) => item.type === 'idle' && item.days);

describe('attention', () => {
  it('reports a session only when it runs over 4 hours', () => {
    expect(attention({ running: runningFor(4 * HOUR) })).toEqual([]);
    expect(attention({ running: runningFor(4 * HOUR + 1) })).toMatchObject([{ type: 'longRunning', task: { title: 'Long' } }]);
  });

  it.each([
    [2, 0, false],
    [3, 2, false],
    [3, 1, true],
    [4, 2, false],
    [5, 2, true],
  ])('last week with %i planned and %i done: %s', (planned, done, reported) => {
    const lastWeek = { weekStart: '2027-02-06', planned, done };
    expect(attention({ lastWeek })).toEqual(reported ? [{ type: 'weekBehind', ...lastWeek }] : []);
  });

  it('calls a project idle from 10 local days on', () => {
    expect(idleDays({ lastSessionEnd: at('2027-02-11', '00:01') })).toEqual([]);
    expect(idleDays({ lastSessionEnd: at('2027-02-10', '23:59') })).toEqual([10]);
  });

  it('counts idle days from the latest of session, finish, creation and start date', () => {
    const old = at('2027-01-05');
    expect(idleDays({})).toEqual([50]);
    expect(idleDays({ lastSessionEnd: old, lastFinish: at('2027-02-01') })).toEqual([19]);
    expect(idleDays({ lastSessionEnd: at('2027-02-02'), lastFinish: old })).toEqual([18]);
    expect(idleDays({ lastSessionEnd: old, startDate: '2027-02-03' })).toEqual([17]);
    expect(idleDays({ lastSessionEnd: old, createdAt: new Date(at('2027-02-04')) })).toEqual([16]);
  });

  it('never calls a project idle before it starts', () => expect(idleDays({ startDate: '2027-03-20' })).toEqual([]));

  it('names projects due within a week, today or before, earliest first', () => {
    // Worked on just now, so none of them is idle.
    const due = (name: string, dueDate: string | null, changes: Partial<ProjectActivity> = {}) => project(name, { dueDate, lastSessionEnd: now, ...changes });
    const items = attention({
      projects: [due('In 8 days', '2027-02-28'), due('In 7 days', '2027-02-27'), due('Late', '2027-01-31'), due('Today', '2027-02-20', { openTasks: 0 }), due('Never', null)],
    });
    expect(items).toMatchObject([
      { type: 'due', project: { name: 'Late' }, dueDate: '2027-01-31', openTasks: 1 },
      { type: 'due', project: { name: 'Today' }, dueDate: '2027-02-20', openTasks: 0 },
      { type: 'due', project: { name: 'In 7 days' }, dueDate: '2027-02-27', openTasks: 1 },
    ]);
    expect(items).toHaveLength(3);
  });

  it('does not name a due date before the project starts', () => {
    const dueOn = (startDate: string) => attention({ projects: [project('P', { startDate, dueDate: '2027-02-25' })] }).map(({ type }) => type);
    expect(dueOn('2027-02-21')).toEqual([]);
    expect(dueOn('2027-02-20')).toEqual(['due']);
  });

  it('says one thing about a project that is both due and idle', () => {
    expect(attention({ projects: [project('P', { dueDate: '2027-02-21' })] }).map(({ type }) => type)).toEqual(['due']);
    // Too far away to be named, so what is said is that nothing happens.
    expect(attention({ projects: [project('P', { dueDate: '2027-05-01' })] }).map(({ type }) => type)).toEqual(['idle']);
  });

  it('never calls a project without open tasks idle', () => expect(attention({ projects: [project('P', { openTasks: 0 })] })).toEqual([]));

  it('keeps the order: running, due, most postponed, last week, longest idle', () => {
    const input = {
      running: runningFor(5 * HOUR),
      postponed: [task('Three', { postponedCount: 3 }), task('Six', { postponedCount: 6 })],
      lastWeek: { weekStart: '2027-02-06', planned: 4, done: 0 },
      projects: [project('Newer', { createdAt: new Date(at('2027-02-01')) }), project('Older')],
    } as const;
    const order = (more: ProjectActivity[]) =>
      attention({ ...input, postponed: [...input.postponed], projects: [...input.projects, ...more] }).map((item) => (item.type === 'postponed' ? item.count : item.type));
    expect(order([])).toEqual(['longRunning', 6, 3, 'weekBehind', 'idle']);
    expect(attention({ ...input, postponed: [], projects: [...input.projects] }).filter(({ type }) => type === 'idle')).toMatchObject([{ project: { name: 'Older' }, days: 50 }, { project: { name: 'Newer' } }]);
    expect(order([project('Due', { dueDate: '2027-02-22' })])).toEqual(['longRunning', 'due', 6, 3, 'weekBehind']);
  });

  it('stops at 5 items', () => {
    const projects = ['1', '2', '3', '4', '5', '6'].map((day) => project(day, { createdAt: new Date(at(`2027-01-0${day}`)) }));
    const names = attention({ projects }).map((item) => item.type === 'idle' && item.project.name);
    expect(names).toEqual(['1', '2', '3', '4', '5']);
  });
});
