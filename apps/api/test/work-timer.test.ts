import type { Task } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

const MINUTE = 60_000;
const START = Date.parse('2027-01-06T10:00:00.000Z');
const minute = (n: number) => new Date(START + n * MINUTE).toISOString();
/** Sets the clock to `n` minutes after the start of the test. */
const at = (n: number) => vi.setSystemTime(START + n * MINUTE);

let server: TestServer;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

const newTask = (title = 'Write') => server.client.ok('createTask', { body: { title } });
const act = (action: 'start' | 'stop' | 'complete' | 'reopen', task: Task) => server.client.ok(`${action}Task`, { params: { id: task.id } });
const detail = (task: Task) => server.client.ok('getTask', { params: { id: task.id } });
const sessionsOf = async (task: Task) => (await detail(task)).entries.map((e) => [e.startedAt, e.endedAt]).reverse();

type State = 'todo' | 'started' | 'running' | 'done';
/** A task in this state at minute 5. */
async function taskIn(state: State): Promise<Task> {
  const task = await newTask();
  if (state !== 'todo') await act('start', task);
  at(3);
  if (state === 'started') await act('stop', task);
  if (state === 'done') await act('complete', task);
  at(5);
  return task;
}
const past = [minute(0), minute(3)];

describe('every action in every state', () => {
  it.each<[State, unknown[]]>([
    ['todo', [[minute(5), null]]],
    ['started', [past, [minute(5), null]]],
    ['running', [[minute(0), null]]],
    ['done', [past, [minute(5), null]]],
  ])('start when %s', async (state, sessions) => {
    const task = await taskIn(state);
    const runningSince = state === 'running' ? minute(0) : minute(5);
    expect(await act('start', task)).toMatchObject({ status: 'running', runningSince, completedAt: null });
    expect(await sessionsOf(task)).toEqual(sessions);
  });

  it.each<[State, State, unknown[]]>([
    ['todo', 'todo', []],
    ['started', 'started', [past]],
    ['running', 'started', [[minute(0), minute(5)]]],
    ['done', 'done', [past]],
  ])('stop when %s', async (state, after, sessions) => {
    const task = await taskIn(state);
    const stopped = await act('stop', task);
    expect(stopped).toMatchObject({ status: after, runningSince: null, completedAt: state === 'done' ? minute(3) : null });
    expect(await sessionsOf(task)).toEqual(sessions);
  });

  it.each<[State, string, number, unknown[]]>([
    ['todo', minute(5), 0, []],
    ['started', minute(5), 180, [past]],
    ['running', minute(5), 300, [[minute(0), minute(5)]]],
    ['done', minute(3), 180, [past]],
  ])('complete when %s', async (state, completedAt, trackedSeconds, sessions) => {
    const task = await taskIn(state);
    expect(await act('complete', task)).toMatchObject({ status: 'done', completedAt, trackedSeconds, runningSince: null });
    expect(await sessionsOf(task)).toEqual(sessions);
  });

  it.each<[State, State]>([
    ['todo', 'todo'],
    ['started', 'started'],
    ['running', 'running'],
    ['done', 'started'],
  ])('reopen when %s', async (state, after) => {
    const task = await taskIn(state);
    const before = await sessionsOf(task);
    expect(await act('reopen', task)).toMatchObject({ status: after, completedAt: null });
    expect(await sessionsOf(task)).toEqual(before);
  });

  it('a task finished without ever starting goes back to not started', async () => {
    const task = await newTask('Pay the bill');
    await act('complete', task);
    expect((await act('reopen', task)).status).toBe('todo');
  });
});

describe('one running task', () => {
  it('stops the other one at the moment the new one starts', async () => {
    const [first, second] = [await newTask('First'), await newTask('Second')];
    await act('start', first);
    at(7);
    await act('start', second);
    expect(await detail(first)).toMatchObject({ status: 'started', trackedSeconds: 420, runningSince: null });
    expect(await sessionsOf(first)).toEqual([[minute(0), minute(7)]]);
    expect(await sessionsOf(second)).toEqual([[minute(7), null]]);
  });

  it('holds when two tasks are started at the same moment', async () => {
    const tasks = [await newTask('First'), await newTask('Second')];
    await Promise.all(tasks.map((task) => act('start', task)));
    const list = await server.client.ok('listTasks', {});
    expect(list.map((task) => task.status).sort()).toEqual(['running', 'started']);
    expect(await server.database.client.execute('select count(*) as n from time_entries')).toMatchObject({ rows: [{ n: 2 }] });
  });

  it('writes one session when the same task is started twice at the same moment', async () => {
    const task = await newTask();
    await Promise.all([act('start', task), act('start', task)]);
    expect(await sessionsOf(task)).toEqual([[minute(0), null]]);
  });

  it('leaves the running task alone when another one is stopped, finished or reopened', async () => {
    const [running, other] = [await newTask('Running'), await newTask('Other')];
    await act('start', running);
    at(2);
    for (const action of ['stop', 'complete', 'reopen'] as const) await act(action, other);
    expect(await detail(running)).toMatchObject({ status: 'running', runningSince: minute(0) });
  });
});

it('survives a server clock that was set back while the timer ran', async () => {
  const task = await newTask();
  await act('start', task);
  at(-10);
  expect(await act('stop', task)).toMatchObject({ status: 'started', trackedSeconds: 0 });
  expect(await sessionsOf(task)).toEqual([[minute(0), minute(0)]]);
});
