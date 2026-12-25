import type { TransactionMode } from '@libsql/client';
import type { Task } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
/** Noon in Cairo on this day of January 2027. */
const noon = (day: number) => Date.parse(`2027-01-${String(day).padStart(2, '0')}T10:00:00.000Z`);
const jan = (day: number) => `2027-01-${String(day).padStart(2, '0')}`;
const on = (day: number | null) => (day === null ? null : jan(day));
/** Jumps ahead, with a fresh access cookie because the old one has expired by then. */
async function goTo(instant: number) {
  vi.setSystemTime(instant);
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

const plan = (plannedDate: string | null, title = 'Write') => server.client.ok('createTask', { body: { title, plannedDate } });
const setDay = (task: Task, plannedDate: string | null) => server.client.ok('updateTask', { params: { id: task.id }, body: { plannedDate } });
const move = (tasks: Task[], toDate: string | null) => server.client.ok('moveTasks', { body: { taskIds: tasks.map((task) => task.id), toDate } });
const undoMove = (tasks: Task[], toDate: string | null) =>
  server.client.ok('moveTasks', { body: { taskIds: tasks.map((task) => task.id), toDate, undo: true } });
const act = (action: 'start' | 'complete' | 'reopen', task: Task) => server.client.ok(`${action}Task`, { params: { id: task.id } });

/** Where the task is, and its postponements oldest first as [from, to]. */
async function historyOf(task: Task) {
  const detail = await server.client.ok('getTask', { params: { id: task.id } });
  expect(detail.postponedCount).toBe(detail.postponements.length);
  return [detail.plannedDate, ...detail.postponements.map((p) => [p.fromDate, p.toDate]).reverse()];
}

/** The fields named by a 400 answer. */
async function invalidFields(name: 'createTask' | 'updateTask' | 'moveTasks', input: object): Promise<string[]> {
  const response = await server.client.raw(name, input);
  expect(response.status).toBe(400);
  return Object.keys((await response.json()).error.fields);
}

describe('planning, which leaves no trace', () => {
  it.each([
    ['nowhere', 'today', null, 6],
    ['nowhere', 'a later day', null, 9],
    ['a later day', 'an even later one', 8, 9],
    ['a later day', 'an earlier one', 9, 8],
    ['a later day', 'today', 9, 6],
    ['a later day', 'nowhere', 9, null],
    ['today', 'today', 6, 6],
  ])('from %s to %s', async (_, __, from, to) => {
    const task = await plan(on(from));
    await setDay(task, on(to));
    expect(await historyOf(task)).toEqual([on(to)]);
  });

  it('keeps a day that has passed when the same value is sent again', async () => {
    const task = await plan(jan(6));
    await goTo(noon(8));
    const body = { title: 'Rewrite', plannedDate: jan(6) };
    expect(await server.client.ok('updateTask', { params: { id: task.id }, body })).toMatchObject(body);
    expect(await move([task], jan(6))).toMatchObject([{ plannedDate: jan(6) }]);
    expect(await historyOf(task)).toEqual([jan(6)]);
  });
});

describe('postponing', () => {
  it.each([
    ['today', 'a later day', 8, 9],
    ['today', 'nowhere', 8, null],
    ['a past day', 'today', 6, 8],
    ['a past day', 'a later day', 6, 9],
    ['a past day', 'nowhere', 6, null],
  ])('is written from %s to %s', async (_, __, from, to) => {
    const [byEdit, byMove] = [await plan(jan(from)), await plan(jan(from))];
    await goTo(noon(8));
    await setDay(byEdit, on(to));
    await move([byMove], on(to));
    for (const task of [byEdit, byMove]) expect(await historyOf(task)).toEqual([on(to), [jan(from), on(to)]]);
  });

  it('counts each day that was left behind', async () => {
    const task = await plan(jan(6));
    for (const day of [7, 8, 9]) {
      await setDay(task, jan(day));
      await goTo(noon(day));
    }
    expect(await historyOf(task)).toEqual([jan(9), [jan(6), jan(7)], [jan(7), jan(8)], [jan(8), jan(9)]]);
    expect((await server.client.ok('listTasks', {}))[0]?.postponedCount).toBe(3);
  });

  it('keeps one row for each day: leaving it again changes where the task went', async () => {
    const task = await plan(jan(6));
    await setDay(task, jan(7));
    // A finished task may go back to any day, and that is not an undo.
    await act('complete', task);
    await setDay(task, jan(6));
    await act('reopen', task);
    expect(await historyOf(task)).toEqual([jan(6), [jan(6), jan(7)]]);
    await setDay(task, jan(9));
    expect(await historyOf(task)).toEqual([jan(9), [jan(6), jan(9)]]);
    await setDay(task, null);
    expect(await historyOf(task)).toEqual([null, [jan(6), jan(9)]]);
  });
});

describe('undoing on the same day', () => {
  it.each([[7], [null]])('takes back a move from today to %s', async (to) => {
    const task = await plan(jan(6));
    await setDay(task, on(to));
    await setDay(task, jan(6));
    expect(await historyOf(task)).toEqual([jan(6)]);
  });

  it('takes back "move all to today", each task to its own past day', async () => {
    const [monday, tuesday, other] = [await plan(jan(6)), await plan(jan(7)), await plan(jan(7))];
    await goTo(noon(9));
    await move([monday, tuesday, other], jan(9));
    expect(await historyOf(other)).toEqual([jan(9), [jan(7), jan(9)]]);
    expect(await move([monday], jan(6))).toMatchObject([{ id: monday.id, plannedDate: jan(6), postponedCount: 0 }]);
    expect(await move([tuesday, other], jan(7))).toHaveLength(2);
    expect(await historyOf(monday)).toEqual([jan(6)]);
    expect(await historyOf(tuesday)).toEqual([jan(7)]);
    expect(await historyOf(other)).toEqual([jan(7)]);
  });

  it('takes back several moves, one step or all of them', async () => {
    const [oneStep, allSteps] = [await plan(jan(6)), await plan(jan(6))];
    await goTo(noon(8));
    for (const day of [8, 9]) await move([oneStep, allSteps], jan(day));
    expect(await historyOf(oneStep)).toEqual([jan(9), [jan(6), jan(8)], [jan(8), jan(9)]]);
    await setDay(oneStep, jan(8));
    expect(await historyOf(oneStep)).toEqual([jan(8), [jan(6), jan(8)]]);
    await setDay(allSteps, jan(6));
    expect(await historyOf(allSteps)).toEqual([jan(6)]);
  });

  it('keeps postponements from earlier days', async () => {
    const task = await plan(jan(6));
    await setDay(task, jan(7));
    await goTo(noon(7));
    await setDay(task, jan(8));
    await setDay(task, jan(7));
    expect(await historyOf(task)).toEqual([jan(7), [jan(6), jan(7)]]);
  });

  it.each([[null], [9]])('takes back a move from %s to today, which was planning', async (from) => {
    const task = await plan(on(from));
    await move([task], jan(6));
    expect(await undoMove([task], on(from))).toMatchObject([{ plannedDate: on(from), postponedCount: 0 }]);
    expect(await historyOf(task)).toEqual([on(from)]);
  });

  it('deletes the row of the move it takes back', async () => {
    const task = await plan(jan(6));
    await goTo(noon(8));
    await move([task], jan(8));
    await undoMove([task], jan(6));
    expect(await historyOf(task)).toEqual([jan(6)]);
  });

  it('writes the postponement again when moving back was itself the mistake', async () => {
    const task = await plan(jan(6));
    for (const day of [9, 6, 9]) await move([task], jan(day));
    expect(await historyOf(task)).toEqual([jan(9), [jan(6), jan(9)]]);
  });

  it('takes back a move off a day that had been left on an earlier day too', async () => {
    const task = await plan(jan(6));
    await setDay(task, jan(7));
    await goTo(noon(8));
    await act('complete', task);
    await setDay(task, jan(6));
    await act('reopen', task);
    await move([task], jan(8));
    expect(await historyOf(task)).toEqual([jan(8), [jan(6), jan(8)]]);
    await move([task], jan(6));
    expect(await historyOf(task)).toEqual([jan(6)]);
  });

  it('is over at local midnight, not at midnight UTC', async () => {
    const task = await plan(jan(6));
    await goTo(Date.parse('2027-01-08T21:30:00Z')); // 23:30 on the 8th in Cairo
    await setDay(task, jan(8));
    vi.setSystemTime(Date.parse('2027-01-08T21:40:00Z'));
    await setDay(task, jan(6));
    await setDay(task, jan(8));
    vi.setSystemTime(Date.parse('2027-01-08T22:10:00Z')); // 00:10 on the 9th
    await server.client.ok('refresh');
    expect(await invalidFields('updateTask', { params: { id: task.id }, body: { plannedDate: jan(6) } })).toEqual(['plannedDate']);
    expect(await historyOf(task)).toEqual([jan(8), [jan(6), jan(8)]]);
  });
});

describe('a day that has passed', () => {
  it('is refused for a new task', async () => {
    expect(await invalidFields('createTask', { body: { title: 'Late', plannedDate: jan(5) } })).toEqual(['plannedDate']);
    expect(await server.client.ok('listTasks', {})).toEqual([]);
  });

  it('is judged in the time zone of the user', async () => {
    await goTo(Date.parse('2027-01-08T22:30:00Z')); // already the 9th in Cairo
    expect(await invalidFields('createTask', { body: { title: 'Late', plannedDate: jan(8) } })).toEqual(['plannedDate']);
    await server.client.ok('updateMe', { body: { timeZone: 'America/New_York' } });
    expect((await plan(jan(8))).plannedDate).toBe(jan(8));
  });

  it('is refused when moving, and nothing else in the request happens', async () => {
    const [planned, unplanned] = [await plan(jan(7)), await plan(null)];
    for (const task of [planned, unplanned]) {
      expect(await invalidFields('updateTask', { params: { id: task.id }, body: { title: 'New', plannedDate: jan(5) } })).toEqual(['plannedDate']);
    }
    expect(await invalidFields('moveTasks', { body: { taskIds: [planned.id, unplanned.id], toDate: jan(5) } })).toEqual(['toDate']);
    expect(await invalidFields('moveTasks', { body: { taskIds: [planned.id], toDate: jan(5), undo: true } })).toEqual(['toDate']);
    expect(await server.client.ok('listTasks', {})).toEqual([planned, unplanned]);
  });

  it('is refused for all when only some of them were there', async () => {
    const [was, wasNot] = [await plan(jan(6)), await plan(jan(8))];
    await goTo(noon(8));
    await move([was], jan(8));
    expect(await invalidFields('moveTasks', { body: { taskIds: [was.id, wasNot.id], toDate: jan(6) } })).toEqual(['toDate']);
    expect(await historyOf(was)).toEqual([jan(8), [jan(6), jan(8)]]);
    expect(await historyOf(wasNot)).toEqual([jan(8)]);
  });
});

describe('finished tasks', () => {
  it('can be given any day, without a postponement', async () => {
    const task = await plan(jan(6));
    await act('complete', task);
    for (const day of [jan(9), jan(2), null, jan(6)]) {
      await setDay(task, day);
      expect(await historyOf(task)).toEqual([day]);
    }
  });

  it('stay where they are when a group is moved', async () => {
    const [open, done] = [await plan(jan(6)), await plan(jan(6))];
    await act('complete', done);
    expect((await move([open, done], jan(7))).map((task) => task.id)).toEqual([open.id]);
    expect(await historyOf(done)).toEqual([jan(6)]);
    expect(await move([done], jan(1))).toEqual([]);
  });
});

it('moves a running task without stopping it, and each task once', async () => {
  const task = await plan(jan(6));
  await act('start', task);
  expect(await move([task, task], jan(7))).toMatchObject([{ id: task.id, status: 'running', plannedDate: jan(7), postponedCount: 1 }]);
});

it('moves nothing when one of the tasks does not exist', async () => {
  const [task, deleted] = [await plan(jan(6)), await plan(jan(6))];
  await server.client.ok('deleteTask', { params: { id: deleted.id } });
  expect(await server.client.fail('moveTasks', { body: { taskIds: [task.id, deleted.id], toDate: jan(7) } })).toBe('NOT_FOUND');
  expect(await historyOf(task)).toEqual([jan(6)]);
});

/** Counts what `work` sends to the database, in and out of transactions. */
async function countStatements(work: () => Promise<unknown>): Promise<number> {
  const { client } = server.database;
  const spies: Pick<MockInstance, 'mock' | 'mockRestore'>[] = [vi.spyOn(client, 'execute'), vi.spyOn(client, 'batch')];
  const open = client.transaction.bind(client);
  const transaction = vi.spyOn(client, 'transaction').mockImplementation(async (mode: TransactionMode = 'write') => {
    const tx = await open(mode);
    spies.push(vi.spyOn(tx, 'execute'), vi.spyOn(tx, 'batch'));
    return tx;
  });
  await work();
  const count = spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
  for (const spy of [transaction, ...spies]) spy.mockRestore();
  return count;
}

it('postpones and undoes 200 tasks with as many statements as 1', async () => {
  const course = await server.client.ok('createProject', { body: { name: 'Course', kind: 'course', lessonCount: 200 } });
  const lessons = await server.client.ok('listTasks', { query: { projectId: course.id } });
  await move(lessons, jan(6));
  const single = await plan(jan(6));
  await goTo(noon(8));

  const one = [await countStatements(() => move([single], jan(8))), await countStatements(() => move([single], jan(6)))];
  let moved: Task[] = [];
  const many = [
    await countStatements(async () => { moved = await move(lessons, jan(8)); }),
    await countStatements(() => move(lessons, jan(6))),
  ];
  expect(moved).toHaveLength(200);
  expect(moved.every((task) => task.plannedDate === jan(8) && task.postponedCount === 1)).toBe(true);
  // The sign-in check is one of them; a count this high also proves that counting works.
  expect(one[0]).toBeGreaterThan(4);
  expect(many).toEqual(one);
  const after = await server.client.ok('listTasks', { query: { projectId: course.id } });
  expect(after.every((task) => task.plannedDate === jan(6) && task.postponedCount === 0)).toBe(true);
});
