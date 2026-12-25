import type { RequestOf, Task } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

/** 6 January 2027 is a Wednesday. */
const jan = (day: number) => `2027-01-${String(day).padStart(2, '0')}`;
const noon = (day: number) => Date.parse(`${jan(day)}T10:00:00.000Z`);
const SUNDAYS = { every: 'week' as const, weekdays: [0] };
const DAILY = { every: 'week' as const, weekdays: [0, 1, 2, 3, 4, 5, 6] };

let server: TestServer;
async function goTo(day: number) {
  vi.setSystemTime(noon(day));
  await server.client.ok('refresh');
}
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: noon(6) });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

const add = (body: RequestOf<'createTask'>['body']) => server.client.ok('createTask', { body });
const change = ({ id }: Task, body: RequestOf<'updateTask'>['body']) => server.client.ok('updateTask', { params: { id }, body });
const act = (action: 'start' | 'stop' | 'complete' | 'reopen' | 'skip', { id }: Task) => server.client.ok(`${action}Task`, { params: { id } });
const get = ({ id }: Task) => server.client.ok('getTask', { params: { id } });
const open = () => server.client.ok('listTasks', { query: { state: 'open' } });
const gym = async (repeat: RequestOf<'updateTask'>['body']['repeat'] = SUNDAYS, plannedDate: string | null = null) =>
  change(await add({ title: 'Gym', plannedDate }), { repeat });
const invalidField = async (name: 'updateTask' | 'skipTask' | 'orderTasks', input: object) => {
  const response = await server.client.raw(name, input);
  expect(response.status).toBe(400);
  return Object.keys((await response.json()).error.fields);
};

describe('a rule', () => {
  it('gives the task its first day, which is not a postponement', async () => {
    const task = await gym(SUNDAYS, jan(6));
    expect(task).toMatchObject({ plannedDate: jan(10), repeat: SUNDAYS, postponedCount: 0 });
  });

  it('leaves a task that is on one of its days, and starts today when today is one', async () => {
    expect((await gym(SUNDAYS, jan(17))).plannedDate).toBe(jan(17));
    expect((await gym(DAILY)).plannedDate).toBe(jan(6));
  });

  it('counts the day that a late task leaves', async () => {
    const task = await add({ title: 'Late', plannedDate: jan(6) });
    await goTo(8);
    expect(await change(task, { repeat: SUNDAYS })).toMatchObject({ plannedDate: jan(10), postponedCount: 1 });
  });

  it('can be changed and ended', async () => {
    const task = await gym();
    expect(await change(task, { repeat: { every: 'month', day: 31 } })).toMatchObject({ plannedDate: jan(31), repeat: { every: 'month', day: 31 } });
    expect(await change(task, { repeat: null })).toMatchObject({ plannedDate: jan(31), repeat: null });
    await act('complete', task);
    expect(await open()).toEqual([]);
  });

  it('is not for finished tasks, courses, or without days', async () => {
    const task = await add({ title: 'Once' });
    await act('complete', task);
    expect(await invalidField('updateTask', { params: { id: task.id }, body: { repeat: SUNDAYS } })).toEqual(['repeat']);
    const course = await server.client.ok('createProject', { body: { name: 'C', kind: 'course', lessonCount: 1 } });
    const [lesson] = await server.client.ok('listTasks', { query: { projectId: course.id } });
    expect(await invalidField('updateTask', { params: { id: lesson!.id }, body: { repeat: SUNDAYS } })).toEqual(['repeat']);
    const repeating = await gym();
    expect(await invalidField('updateTask', { params: { id: repeating.id }, body: { projectId: course.id } })).toEqual(['projectId']);
    for (const weekdays of [[], [1, 1], [7]]) {
      expect(await server.client.fail('updateTask', { params: { id: repeating.id }, body: { repeat: { every: 'week', weekdays } } })).toBe('VALIDATION');
    }
  });
});

describe('finishing', () => {
  it('creates the task again as it was, for the next day of the rule', async () => {
    const task = await gym();
    await change(task, { note: 'Bring water', plannedMinutes: 60, priority: 'high', title: 'Swim' });
    await goTo(10);
    await act('complete', task);
    const [next, ...others] = await open();
    expect(others).toEqual([]);
    expect(next).toMatchObject({ title: 'Swim', plannedDate: jan(17), plannedMinutes: 60, priority: 'high', repeat: SUNDAYS, status: 'todo', trackedSeconds: 0 });
    expect(next!.position).toBeGreaterThan(task.position);
    expect((await get(next!)).note).toBe('Bring water');
    expect((await get(task)).repeat).toBeNull();
    await act('complete', task);
    expect(await open()).toHaveLength(1);
  });

  it.each([
    ['late, before the next day', 12, undefined, 17],
    ['late by more than one', 25, undefined, 31],
    ['late, on the next day itself', 17, undefined, 24],
    ['before its day', 8, undefined, 17],
    ['on an earlier day it was moved to', 8, 8, 17],
    ['on a later day it was moved to', 12, 12, 17],
  ])('%s never brings the same day twice', async (_, finishedOn, movedTo, next) => {
    const task = await gym();
    if (movedTo) await change(task, { plannedDate: jan(movedTo) });
    await goTo(finishedOn);
    await act('complete', task);
    expect((await open()).map((t) => t.plannedDate)).toEqual([jan(next)]);
  });

  it('keeps the last day of short months', async () => {
    const rent = await gym({ every: 'month', day: 31 });
    await goTo(31);
    await act('complete', rent);
    expect((await open())[0]!.plannedDate).toBe('2027-02-28');
  });
});

describe('opening it again', () => {
  it.each(['reopen', 'start'] as const)('by %s takes back the untouched next one', async (how) => {
    const task = await gym();
    await goTo(10);
    await act('complete', task);
    await act(how, task);
    expect(await open()).toMatchObject([{ id: task.id, plannedDate: jan(10), repeat: SUNDAYS }]);
    await act('complete', task);
    expect((await open()).map((t) => t.plannedDate)).toEqual([jan(17)]);
  });

  it.each(['edited', 'worked on', 'finished'])('leaves a next one that was %s, which keeps the rule', async (what) => {
    const task = await gym(DAILY);
    await act('complete', task);
    const [next] = await open();
    vi.setSystemTime(noon(6) + 60_000);
    if (what === 'edited') await change(next!, { title: 'Run' });
    else if (what === 'finished') await act('complete', next!);
    else for (const step of ['start', 'stop'] as const) await act(step, next!);
    await act('reopen', task);
    expect((await get(task)).repeat).toBeNull();
    expect((await open()).filter((t) => t.repeat)).toHaveLength(1);
    expect(await get(next!)).toBeTruthy();
  });
});

describe('leaving one out', () => {
  it('moves the task to its next day, and Undo brings it back', async () => {
    const task = await gym();
    await goTo(10);
    expect(await act('skip', task)).toMatchObject({ id: task.id, plannedDate: jan(17), postponedCount: 1 });
    await server.client.ok('moveTasks', { body: { taskIds: [task.id], toDate: jan(10), undo: true } });
    expect(await get(task)).toMatchObject({ plannedDate: jan(10), postponedCount: 0 });
    await act('complete', task);
    expect((await open()).map((t) => t.plannedDate)).toEqual([jan(17)]);
  });

  it('of a late one goes to today when today is its day', async () => {
    const task = await gym();
    await goTo(17);
    expect((await act('skip', task)).plannedDate).toBe(jan(17));
  });

  it('is only for repeating tasks', async () => {
    const task = await add({ title: 'Once' });
    expect(await invalidField('skipTask', { params: { id: task.id } })).toEqual(['repeat']);
  });
});

it('a paused project keeps the rule, and gives the task a day when it is active again', async () => {
  const project = await server.client.ok('createProject', { body: { name: 'Health', kind: 'project' } });
  const task = await change(await add({ title: 'Gym', projectId: project.id }), { repeat: SUNDAYS });
  const setStatus = (status: 'active' | 'paused') => server.client.ok('updateProject', { params: { id: project.id }, body: { status } });
  await setStatus('paused');
  expect(await get(task)).toMatchObject({ plannedDate: null, repeat: SUNDAYS });
  await goTo(20);
  await setStatus('active');
  expect((await get(task)).plannedDate).toBe(jan(24));
});

it('deleting the task ends the repeating, and deleting a finished one does not', async () => {
  const task = await gym(DAILY);
  await act('complete', task);
  await server.client.ok('deleteTask', { params: { id: task.id } });
  const [next] = await open();
  expect(next!.repeat).toEqual(DAILY);
  await server.client.ok('deleteTask', { params: { id: next!.id } });
  expect((await server.database.client.execute('select count(*) from task_repeats')).rows[0]![0]).toBe(0);
});

it('the week names the days on which it will come again', async () => {
  const task = await gym({ every: 'week', weekdays: [0, 3, 5] }, jan(8));
  const expected = async (date: string) =>
    (await server.client.ok('week', { params: { date } })).days.filter((day) => day.expected.length > 0).map((day) => day.date);
  expect(await expected(jan(6))).toEqual([]);
  expect(await expected(jan(10))).toEqual([jan(10), jan(13), jan(15)]);
  await change(task, { plannedDate: jan(12) });
  expect(await expected(jan(10))).toEqual([jan(13), jan(15)]);
  await change(task, { plannedDate: null });
  expect(await expected(jan(10))).toEqual([]);
});

describe('the order of a day', () => {
  const titles = async () => (await server.client.ok('today')).tasks.map((task) => task.title);
  const order = (tasks: Task[]) => server.client.ok('orderTasks', { body: { taskIds: tasks.map((task) => task.id) } });

  it('is by priority until someone changes it, and newcomers find their place around that', async () => {
    const [low, a, b, high] = [
      await add({ title: 'low', plannedDate: jan(6), priority: 'low' }), await add({ title: 'a', plannedDate: jan(6) }),
      await add({ title: 'b', plannedDate: jan(6) }), await add({ title: 'high', plannedDate: jan(6), priority: 'high' }),
    ];
    expect(await titles()).toEqual(['high', 'a', 'b', 'low']);
    await order([b, low, high, a]);
    expect(await titles()).toEqual(['b', 'low', 'high', 'a']);
    await add({ title: 'new', plannedDate: jan(6) });
    await add({ title: 'urgent', plannedDate: jan(6), priority: 'high' });
    expect(await titles()).toEqual(['urgent', 'b', 'low', 'high', 'a', 'new']);
    await change(b, { priority: 'normal' });
    expect((await titles())[1]).toBe('b');
    await change(b, { priority: 'low' });
    expect((await titles()).at(-1)).toBe('b');
    const { days } = await server.client.ok('week', { params: { date: jan(6) } });
    expect(days.find((day) => day.date === jan(6))!.tasks.map((task) => task.title)).toEqual(await titles());
  });

  it('is for open tasks of one day', async () => {
    const [today, tomorrow, done] = [await add({ title: 'a', plannedDate: jan(6) }), await add({ title: 'b', plannedDate: jan(7) }), await add({ title: 'c', plannedDate: jan(6) })];
    await act('complete', done);
    for (const other of [tomorrow, done]) {
      expect(await invalidField('orderTasks', { body: { taskIds: [today.id, other.id] } })).toEqual(['taskIds']);
    }
    expect(await server.client.fail('orderTasks', { body: { taskIds: ['00000000-0000-4000-8000-000000000000'] } })).toBe('NOT_FOUND');
  });
});

it('remembers how much fits in a day', async () => {
  expect((await server.client.ok('me')).dayMinutes).toBe(300);
  expect((await server.client.ok('updateMe', { body: { dayMinutes: null } })).dayMinutes).toBeNull();
  expect((await server.client.ok('updateMe', { body: { dayMinutes: 90 } })).dayMinutes).toBe(90);
  expect(await server.client.fail('updateMe', { body: { dayMinutes: 0 } })).toBe('VALIDATION');
});
