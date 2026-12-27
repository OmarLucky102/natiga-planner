import type { RequestOf } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
/** Wednesday in a week that began on Saturday, 2 January. */
const NOW = new Date('2027-01-06T10:00:00Z');
const START = '2027-01-02';
const week = { params: { date: '2027-01-06' } };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

async function moveTo(now: string) {
  vi.setSystemTime(new Date(now));
  await server.client.ok('login', { body: { email: ACCOUNT.email, password: ACCOUNT.password } });
}
const sheet = (date = '2027-01-06') => server.client.ok('weekSheet', { params: { date } });
const dayOf = async (date: string) => (await sheet()).days.find((day) => day.date === date);
const add = (body: RequestOf<'createTask'>['body']) => server.client.ok('createTask', { body });
const finish = async (body: RequestOf<'createTask'>['body']) => server.client.ok('completeTask', { params: { id: (await add(body)).id } });
const goal = (body: RequestOf<'createWeekGoal'>['body'], date = '2027-01-06') => server.client.ok('createWeekGoal', { params: { date }, body });

it('is an empty paper before anything is written', async () => {
  const { days, ...rest } = await sheet();
  expect(rest).toEqual({ start: START, goals: [], gratitude: null, good: null, bad: null, lessons: null, before: { lessons: null, goals: 0 } });
  expect(days).toHaveLength(7);
  expect(days[0]).toEqual({ date: START, score: null, water: 0, note: null });
});

describe('scores', () => {
  it('counts what was planned, what of it was finished, and what came on top', async () => {
    await finish({ title: 'a', plannedDate: '2027-01-06' });
    await add({ title: 'b', plannedDate: '2027-01-06' });
    await finish({ title: 'c', plannedDate: null });
    await add({ title: 'later', plannedDate: '2027-01-07' });
    expect((await dayOf('2027-01-06'))?.score).toEqual({ planned: 2, done: 1, extra: 1 });
    expect((await dayOf('2027-01-07'))?.score, 'a day to come').toBeNull();
    expect((await dayOf('2027-01-05'))?.score, 'a free day').toBeNull();
  });

  it('does not give the day a task that was finished later, nor forget one that was postponed', async () => {
    const late = await add({ title: 'late', plannedDate: '2027-01-06' });
    const moved = await add({ title: 'moved', plannedDate: '2027-01-06' });
    await moveTo('2027-01-07T10:00:00Z');
    await server.client.ok('completeTask', { params: { id: late.id } });
    await server.client.ok('moveTasks', { body: { taskIds: [moved.id], toDate: '2027-01-08' } });
    expect((await dayOf('2027-01-06'))?.score).toEqual({ planned: 2, done: 0, extra: 0 });
    expect((await dayOf('2027-01-07'))?.score).toEqual({ planned: 0, done: 0, extra: 1 });
  });
});

it('keeps water and a note for each day, and changes one without the other', async () => {
  const { client } = server;
  const params = { date: '2027-01-05' };
  await client.ok('saveDayPage', { params, body: { water: 5 } });
  await client.ok('saveDayPage', { params, body: { note: ' نمت بدري ' } });
  expect(await dayOf('2027-01-05')).toMatchObject({ water: 5, note: 'نمت بدري' });
  await client.ok('saveDayPage', { params, body: { water: 0, note: '' } });
  expect(await dayOf('2027-01-05')).toMatchObject({ water: 0, note: null });
  expect(await client.fail('saveDayPage', { params, body: { water: 9 } })).toBe('VALIDATION');
});

it('keeps the review of a week, and shows its lessons in the next one', async () => {
  const { client } = server;
  await client.ok('saveWeekSheet', { ...week, body: { good: 'ذاكرت', lessons: 'أنام بدري' } });
  await client.ok('saveWeekSheet', { ...week, body: { bad: 'الموبايل', good: '' } });
  expect(await sheet(START)).toMatchObject({ good: null, bad: 'الموبايل', lessons: 'أنام بدري' });
  expect((await sheet('2027-01-09')).before.lessons).toBe('أنام بدري');
});

describe('goals', () => {
  it('fills up to the target, and one more only for a limit', async () => {
    const { client } = server;
    const reading = await goal({ kind: 'challenge', title: 'قراية', target: 7 });
    const phone = await goal({ kind: 'challenge', title: 'الموبايل', target: 10, atMost: true });
    expect(reading).toMatchObject({ target: 7, done: 0, atMost: false });
    const change = (id: string, body: RequestOf<'updateWeekGoal'>['body']) => client.ok('updateWeekGoal', { params: { id }, body });
    expect((await change(reading.id, { done: 12 })).done).toBe(7);
    expect((await change(phone.id, { done: 11 })).done).toBe(11);
    expect(await change(reading.id, { target: 3 }), 'a smaller target').toMatchObject({ target: 3, done: 3 });
    expect(await change(phone.id, { atMost: false }), 'no limit any more').toMatchObject({ atMost: false, done: 10 });
    await client.ok('deleteWeekGoal', { params: { id: reading.id } });
    expect((await sheet()).goals.map(({ title }) => title)).toEqual(['الموبايل']);
  });

  it('takes over the goals of the week before, once and with nothing done', async () => {
    const { client } = server;
    const walk = await goal({ kind: 'exercise', title: 'مشي', target: 3 });
    await client.ok('updateWeekGoal', { params: { id: walk.id }, body: { done: 2 } });
    await goal({ kind: 'challenge', title: 'الموبايل', target: 10, atMost: true });
    const next = { params: { date: '2027-01-09' } };
    expect(await sheet('2027-01-09')).toMatchObject({ goals: [], before: { goals: 2 } });
    await client.ok('repeatWeekGoals', next);
    await client.ok('repeatWeekGoals', next);
    expect((await sheet('2027-01-09')).goals).toMatchObject([
      { kind: 'exercise', title: 'مشي', target: 3, done: 0, atMost: false },
      { kind: 'challenge', title: 'الموبايل', target: 10, done: 0, atMost: true },
    ]);
    expect((await sheet()).goals[0]).toMatchObject({ done: 2 });
  });

  it('refuses more than a week can hold', async () => {
    for (let n = 1; n <= 30; n++) await goal({ kind: 'care', title: `هدف ${n}` });
    expect(await server.client.fail('createWeekGoal', { ...week, body: { kind: 'care', title: 'كمان' } })).toBe('VALIDATION');
  });
});

it('still shows what was written after the first day of the week was changed', async () => {
  const { client } = server;
  await client.ok('saveWeekSheet', { ...week, body: { good: 'ذاكرت' } });
  await goal({ kind: 'care', title: 'نوم' });
  await client.ok('updateMe', { body: { weekStart: 1 } });
  // Saturday 2 January now stands in the week that began on Monday, 28 December.
  const now = await sheet('2027-01-02');
  expect(now).toMatchObject({ start: '2026-12-28', good: 'ذاكرت', goals: [{ title: 'نوم' }] });
  await client.ok('saveWeekSheet', { params: { date: '2027-01-02' }, body: { bad: 'سهر' } });
  expect(await sheet('2027-01-02')).toMatchObject({ good: 'ذاكرت', bad: 'سهر' });
});

it('gives a task a time, keeps it on another day and in its next occurrence, and takes it off', async () => {
  const { client } = server;
  const { id, plannedTime } = await add({ title: 'اجتماع', plannedDate: '2027-01-06', plannedTime: '09:30' });
  expect(plannedTime).toBe('09:30');
  await client.ok('moveTasks', { body: { taskIds: [id], toDate: '2027-01-07' } });
  await client.ok('updateTask', { params: { id }, body: { repeat: { every: 'week', weekdays: [0, 1, 2, 3, 4, 5, 6] } } });
  await client.ok('completeTask', { params: { id } });
  const open = await client.ok('listTasks', { query: { state: 'open' } });
  expect(open).toMatchObject([{ title: 'اجتماع', plannedTime: '09:30' }]);
  expect((await client.ok('updateTask', { params: { id: open[0]!.id }, body: { plannedTime: null } })).plannedTime).toBeNull();
  for (const wrong of ['9:30', '24:00', '09:60']) {
    expect(await client.fail('createTask', { body: { title: 'x', plannedTime: wrong } }), wrong).toBe('VALIDATION');
  }
});

describe('copying a task to another day', () => {
  it('takes along what the task is, and leaves the task itself as it was', async () => {
    const { client } = server;
    const label = (await client.ok('createLabel', { body: { name: 'بيت', color: 'teal', icon: 'home' } })).id;
    const { id } = await add({ title: 'سقي الزرع', note: 'البلكونة', url: 'https://example.com/', plannedDate: '2027-01-06', plannedTime: '18:00', plannedMinutes: 20, priority: 'high' });
    await client.ok('updateTask', { params: { id }, body: { labelIds: [label], repeat: { every: 'month', day: 6 } } });
    await client.ok('startTask', { params: { id } });
    const before = await client.ok('getTask', { params: { id } });

    const copy = await client.ok('copyTask', { params: { id }, body: { toDate: '2027-01-08' } });
    expect(copy).toMatchObject({
      title: 'سقي الزرع', url: 'https://example.com/', plannedDate: '2027-01-08', plannedTime: '18:00', plannedMinutes: 20, priority: 'high',
      labels: [{ id: label }], repeat: null, status: 'todo', trackedSeconds: 0, postponedCount: 0,
    });
    expect(copy.id).not.toBe(id);
    expect((await client.ok('getTask', { params: { id: copy.id } })).note).toBe('البلكونة');
    expect(await client.ok('getTask', { params: { id } })).toEqual(before);

    await client.ok('deleteTask', { params: { id: copy.id } });
    expect(await client.ok('getTask', { params: { id } })).toEqual(before);
  });

  it('brings a finished task of the past back as an open one, but never onto a past day', async () => {
    const { client } = server;
    const { id } = await finish({ title: 'جري', plannedDate: '2027-01-06' });
    await moveTo('2027-01-07T10:00:00Z');
    expect(await client.ok('copyTask', { params: { id }, body: { toDate: '2027-01-07' } })).toMatchObject({ status: 'todo', completedAt: null });
    expect(await client.fail('copyTask', { params: { id }, body: { toDate: '2027-01-06' } })).toBe('VALIDATION');
    expect((await dayOf('2027-01-06'))?.score).toEqual({ planned: 1, done: 1, extra: 0 });
  });
});
