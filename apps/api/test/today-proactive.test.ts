import { addDays, zonedInstant } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, startSignedIn, type TestServer } from './harness.js';

const TODAY = '2027-01-28';
const at = (date: string, time: string) => zonedInstant(date, time, ACCOUNT.timeZone);

let server: TestServer;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: at(TODAY, '10:00') });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

async function itIsNow(date: string, time = '10:00') {
  vi.setSystemTime(at(date, time));
  await server.client.ok('login', { body: { email: ACCOUNT.email, password: ACCOUNT.password } });
}
const addTask = (title: string, more: object = {}) => server.client.ok('createTask', { body: { title, ...more } });
const addCourse = (name: string, more: object = {}) => server.client.ok('createProject', { body: { name, kind: 'course', lessonCount: 3, ...more } });
const lessons = (projectId: string) => server.client.ok('listTasks', { query: { projectId } });
const work = async (id: string, minutes: number) => {
  const end = Date.now();
  await server.client.ok('createEntry', {
    params: { id }, body: { startedAt: new Date(end - minutes * 60_000).toISOString(), endedAt: new Date(end).toISOString() },
  });
};
const suggested = async () => (await server.client.ok('today')).suggestions.map(({ task, reason }) => [task.title, reason]);

describe('suggestions', () => {
  it('offer what was begun before, but not what was worked on today', async () => {
    const task = await addTask('Report');
    await work(task.id, 30);
    expect(await suggested()).toEqual([]);
    await itIsNow(addDays(TODAY, 1));
    expect(await suggested()).toEqual([['Report', 'started']]);
    await server.client.ok('completeTask', { params: { id: task.id } });
    expect(await suggested()).toEqual([]);
  });

  it('offer important tasks only while they have no day', async () => {
    await addTask('Ordinary');
    await addTask('Tomorrow', { priority: 'high', plannedDate: addDays(TODAY, 1) });
    const task = await addTask('Important', { priority: 'high' });
    expect(await suggested()).toEqual([['Important', 'important']]);
    await server.client.ok('moveTasks', { body: { taskIds: [task.id], toDate: TODAY } });
    expect(await suggested()).toEqual([]);
  });

  it('offer the next lesson of a course that is moving, unless one has a day already', async () => {
    const course = await addCourse('SQL');
    await addCourse('Untouched');
    expect(await suggested()).toEqual([]);
    const [first, second, third] = await lessons(course.id);
    if (!first || !second || !third) throw new Error('A course without lessons');
    await server.client.ok('completeTask', { params: { id: first.id } });
    expect(await suggested()).toEqual([[second.title, 'next']]);

    await server.client.ok('moveTasks', { body: { taskIds: [third.id], toDate: addDays(TODAY, 2) } });
    expect(await suggested()).toEqual([]);
    await server.client.ok('moveTasks', { body: { taskIds: [third.id], toDate: null } });
    // Nine days later it still moves; after ten it is idle, which is said elsewhere.
    await itIsNow(addDays(TODAY, 9));
    expect(await suggested()).toEqual([[second.title, 'next']]);
    await itIsNow(addDays(TODAY, 10));
    expect(await suggested()).toEqual([]);
  });

  it('leave out projects that are paused or have not begun, and wait for late tasks', async () => {
    const [paused, later] = [await addCourse('Paused'), await addCourse('Later', { startDate: addDays(TODAY, 3) })];
    for (const { id: projectId } of [paused, later]) await addTask('High', { projectId, priority: 'high' });
    await server.client.ok('updateProject', { params: { id: paused.id }, body: { status: 'paused' } });
    expect(await suggested()).toEqual([]);

    await addTask('Important', { priority: 'high' });
    expect(await suggested()).toHaveLength(1);
    await addTask('Will be late', { plannedDate: TODAY });
    await itIsNow(addDays(TODAY, 1));
    expect(await suggested()).toEqual([]);
  });
});

describe('what Money says', () => {
  const signs = async () => (await server.client.ok('today')).attention.filter(({ type }) => type === 'salary' || type === 'limit');
  const add = (kind: 'salary' | 'expense', amount: number, date: string, categoryId: string | null = null) =>
    server.client.ok('createMoneyEntry', { body: { kind, amount, date, categoryId } });

  it('asks for the salary in the week from payday, once there has been one', async () => {
    // The payday of a new account is the 26th.
    expect(await signs()).toEqual([]);
    await add('salary', 1_000_000, '2026-12-26');
    expect(await signs()).toEqual([{ type: 'salary' }]);
    await itIsNow('2027-02-01');
    expect(await signs()).toEqual([{ type: 'salary' }]);
    await itIsNow('2027-02-02');
    expect(await signs()).toEqual([]);

    await itIsNow('2027-02-27');
    expect(await signs()).toEqual([{ type: 'salary' }]);
    await add('salary', 1_000_000, '2027-02-26');
    expect(await signs()).toEqual([]);
  });

  it('warns about the category nearest to its limit, from 80% on, in this month only', async () => {
    const addCategory = async (name: string, monthlyLimit: number | null) => {
      await server.client.ok('createMoneyCategory', { body: { name, monthlyLimit } });
      const { categories } = await server.client.ok('money', { params: { date: TODAY } });
      return categories.find((category) => category.name === name)?.id ?? '';
    };
    const [books, gifts, free] = [await addCategory('Books', 1000), await addCategory('Gifts', 5000), await addCategory('Free', null)];
    await add('expense', 900, '2027-01-25', books);
    await add('expense', 799, TODAY, books);
    await add('expense', 100_000, TODAY, free);
    expect(await signs()).toEqual([]);
    await add('expense', 1, TODAY, books);
    expect(await signs()).toEqual([{ type: 'limit', name: 'Books', spent: 800, monthlyLimit: 1000 }]);
    await add('expense', 5001, TODAY, gifts);
    expect(await signs()).toEqual([{ type: 'limit', name: 'Gifts', spent: 5001, monthlyLimit: 5000 }]);
    await itIsNow('2027-02-26');
    expect(await signs()).toEqual([]);
  });
});
