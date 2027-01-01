import { MAX_FOUND_TASKS } from '@life/contract';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

const NOW = Date.parse('2027-01-06T10:00:00.000Z');

let server: TestServer;
let clock = NOW;
beforeEach(async () => {
  clock = NOW;
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

/** Each a second after the one before. */
async function addTask(title: string, more: object = {}) {
  vi.setSystemTime((clock += 1000));
  return server.client.ok('createTask', { body: { title, ...more } });
}
const addProject = (name: string, more: object = {}) => server.client.ok('createProject', { body: { name, kind: 'project', ...more } });
const search = (q: string) => server.client.ok('search', { query: { q } });
const titles = async (q: string) => (await search(q)).tasks.map(({ task }) => task.title);
const complete = (task: { id: string }) => server.client.ok('completeTask', { params: { id: task.id } });

it('finds tasks as the other lists show them', async () => {
  const task = await addTask('Call the bank', { plannedDate: '2027-01-07', priority: 'high' });
  await addTask('Something else');
  expect(await search('bank')).toEqual({ projects: [], tasks: [{ task, excerpt: null }], ideas: [], more: false });
  expect(await search('nowhere')).toEqual({ projects: [], tasks: [], ideas: [], more: false });
});

it('needs every word, in any order, in the title or in the note', async () => {
  await addTask('Call the bank', { note: 'Ask for Mona about the card' });
  expect(await titles('BANK call')).toEqual(['Call the bank']);
  expect(await titles('ban mona')).toEqual(['Call the bank']);
  expect((await search('ban mona')).tasks[0]?.excerpt).toBe('Ask for Mona about the card');
  expect(await titles('bank omar')).toEqual([]);
  // Not across the end of the title and the start of the note.
  expect(await titles('bankask')).toEqual([]);
});

it('does not mind how Arabic letters are written, on either side', async () => {
  await addTask('روح المكتبة مع أحمد');
  await addTask('رُوح المكتبه مع احمد ١٢');
  expect(await titles('مكتبه أحمد')).toHaveLength(2);
  expect(await titles('المكتبةُ احمد')).toHaveLength(2);
  expect(await titles('12')).toEqual(['رُوح المكتبه مع احمد ١٢']);
});

it('takes signs as they are', async () => {
  await addTask('50% off');
  await addTask("Mona's under_score");
  await addTask('Plain');
  expect(await titles('%')).toEqual(['50% off']);
  expect(await titles('_')).toEqual(["Mona's under_score"]);
  expect(await titles("'")).toEqual(["Mona's under_score"]);
});

it('puts open before finished, title before note, and then the newest first', async () => {
  const [, , early, late] = [
    await addTask('Old bank'), await addTask('New bank'), await addTask('Bank finished early'), await addTask('Bank finished late'),
  ];
  await addTask('In the note', { note: 'the bank' });
  vi.setSystemTime(clock + 10_000);
  await complete(early);
  vi.setSystemTime(clock + 20_000);
  await complete(late);
  expect(await titles('bank')).toEqual(['New bank', 'Old bank', 'In the note', 'Bank finished late', 'Bank finished early']);
});

it('finds projects and courses by name and note, and not their tasks with them', async () => {
  const done = await addProject('Bank site, old');
  await server.client.ok('updateProject', { params: { id: done.id }, body: { status: 'done' } });
  await addProject('Money', { kind: 'course', note: 'How a bank works', lessonCount: 2 });
  const found = await search('bank');
  expect(found.projects.map(({ project, excerpt }) => [project.name, excerpt])).toEqual([['Money', 'How a bank works'], ['Bank site, old', null]]);
  expect(found.tasks).toEqual([]);
});

it('takes as many words as fit', async () => {
  const words = [...'abcdefghijklmnopqrstuvwxyz0123456789'].join(' ');
  await addTask(words.replaceAll(' ', ''));
  expect(await titles(words)).toHaveLength(1);
});

it('leaves out money', async () => {
  await server.client.ok('createMoneyEntry', { body: { kind: 'expense', amount: 100, date: '2027-01-06', note: 'bank fees' } });
  expect(await search('bank')).toEqual({ projects: [], tasks: [], ideas: [], more: false });
});

it('lists no more than the most, and says that there are more', async () => {
  const course = await addProject('SQL', { kind: 'course', lessonCount: MAX_FOUND_TASKS });
  expect(await search('lesson')).toMatchObject({ more: false, tasks: { length: MAX_FOUND_TASKS } });
  vi.setSystemTime(NOW + 1000);
  await server.client.ok('addLessons', { params: { id: course.id }, body: { count: 1 } });
  expect(await search('lesson')).toMatchObject({ more: true, tasks: { length: MAX_FOUND_TASKS } });
  // The newest, and then those that were made at once, in the order of the course.
  expect((await titles('lesson')).slice(0, 2)).toEqual(['Lesson 201', 'Lesson 1']);
});

it('needs something to look for', async () => {
  const { client } = server;
  await addTask('Bank');
  for (const query of [{}, { q: ' ' }, { q: 'x'.repeat(101) }]) expect(await client.fail('search', { query }), JSON.stringify(query)).toBe('VALIDATION');
  // Only a mark, which counts as nothing.
  expect(await titles('ـ')).toEqual([]);
  expect(await server.newClient().fail('search', { query: { q: 'bank' } })).toBe('UNAUTHENTICATED');
});
