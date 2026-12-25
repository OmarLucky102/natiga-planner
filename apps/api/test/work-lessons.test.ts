import type { TransactionMode } from '@libsql/client';
import { type Locale, MAX_COURSE_TASKS } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
beforeEach(async () => { server = await startSignedIn(); });
afterEach(() => server.close());

const speak = (locale: Locale) => server.client.ok('updateMe', { body: { locale } });
const newCourse = (lessonCount?: number) => server.client.ok('createProject', { body: { name: 'Physics', kind: 'course', lessonCount } });
const addLessons = (id: string, count: number) => server.client.ok('addLessons', { params: { id }, body: { count } });
const lessons = (projectId: string) => server.client.ok('listTasks', { query: { projectId } });
const titles = async (projectId: string) => (await lessons(projectId)).map((task) => task.title);
const deleteTitled = async (projectId: string, title: string) => {
  const task = (await lessons(projectId)).find((t) => t.title === title);
  if (!task) throw new Error(`No ${title}`);
  await server.client.ok('deleteTask', { params: { id: task.id } });
};

describe('numbered lessons', () => {
  it.each([
    ['en' as const, ['Lesson 1', 'Lesson 2', 'Lesson 3']],
    ['ar' as const, ['الدرس 1', 'الدرس 2', 'الدرس 3']],
  ])('come with a new course, in the language of the user (%s)', async (locale, expected) => {
    await speak(locale);
    const course = await newCourse(3);
    expect(course).toMatchObject({ kind: 'course', totalTasks: 3, doneTasks: 0 });
    const list = await lessons(course.id);
    expect(list.map((task) => task.title)).toEqual(expected);
    expect(list.map((task) => [task.position, task.plannedDate, task.status])).toEqual([1, 2, 3].map((n) => [n, null, 'todo']));
  });

  it('start from 1 in a course without any', async () => {
    const course = await newCourse();
    expect(await titles(course.id)).toEqual([]);
    expect(await addLessons(course.id, 2)).toMatchObject({ id: course.id, totalTasks: 2 });
    expect(await titles(course.id)).toEqual(['Lesson 1', 'Lesson 2']);
  });

  it('continue from the highest number that is left', async () => {
    const course = await newCourse(4);
    await deleteTitled(course.id, 'Lesson 2');
    await addLessons(course.id, 1);
    expect(await titles(course.id)).toEqual(['Lesson 1', 'Lesson 3', 'Lesson 4', 'Lesson 5']);
    await deleteTitled(course.id, 'Lesson 5');
    await addLessons(course.id, 1);
    const list = await lessons(course.id);
    expect(list.map((task) => [task.title, task.position])).toEqual([['Lesson 1', 1], ['Lesson 3', 3], ['Lesson 4', 4], ['Lesson 5', 5]]);
  });

  it('continue across a change of language', async () => {
    const course = await newCourse(2);
    await speak('ar');
    await addLessons(course.id, 1);
    await speak('en');
    await addLessons(course.id, 1);
    expect(await titles(course.id)).toEqual(['Lesson 1', 'Lesson 2', 'الدرس 3', 'Lesson 4']);
  });

  it('compare numbers as numbers, and only in titles that are exactly a numbered lesson', async () => {
    const course = await newCourse(10);
    for (const title of ['Lesson 40 review', 'My Lesson 50', 'lesson 60', 'Lesson 070', 'Lesson  80', 'Lesson', 'Lesson 9999999999999999999999']) {
      await server.client.ok('createTask', { body: { title, projectId: course.id } });
    }
    await addLessons(course.id, 1);
    expect((await lessons(course.id)).at(-1)).toMatchObject({ title: 'Lesson 11', position: 18 });
  });

  it('do not count those of another course', async () => {
    await newCourse(5);
    const course = await newCourse(1);
    await addLessons(course.id, 1);
    expect(await titles(course.id)).toEqual(['Lesson 1', 'Lesson 2']);
  });

  it('are only for courses', async () => {
    const { client } = server;
    const project = await client.ok('createProject', { body: { name: 'Site', kind: 'project' } });
    expect(await client.fail('addLessons', { params: { id: project.id }, body: { count: 1 } })).toBe('NOT_A_COURSE');
    expect(await client.fail('createProject', { body: { name: 'Site', kind: 'project', lessonCount: 1 } })).toBe('VALIDATION');
    expect(await client.fail('addLessons', { params: { id: crypto.randomUUID() }, body: { count: 1 } })).toBe('NOT_FOUND');
  });
});

it('fills a course up to its limit and no further', async () => {
  const { client } = server;
  const course = await newCourse(300);
  for (const count of [300, 300, 99]) await addLessons(course.id, count);
  const invalidField = async (name: 'addLessons' | 'createTask' | 'updateTask', input: object) => {
    const response = await client.raw(name, input);
    expect(response.status).toBe(400);
    return Object.keys((await response.json()).error.fields);
  };
  expect(await invalidField('addLessons', { params: { id: course.id }, body: { count: 2 } })).toEqual(['count']);
  expect((await addLessons(course.id, 1)).totalTasks).toBe(MAX_COURSE_TASKS);
  expect(await invalidField('addLessons', { params: { id: course.id }, body: { count: 1 } })).toEqual(['count']);

  const inboxTask = await client.ok('createTask', { body: { title: 'Extra' } });
  expect(await invalidField('createTask', { body: { title: 'Extra', projectId: course.id } })).toEqual(['projectId']);
  expect(await invalidField('updateTask', { params: { id: inboxTask.id }, body: { projectId: course.id } })).toEqual(['projectId']);
  expect(await lessons(course.id)).toHaveLength(MAX_COURSE_TASKS);
});

it('writes 300 lessons as fast as one: in one statement', async () => {
  const { client } = server.database;
  const statements: number[] = [];
  const open = client.transaction.bind(client);
  const transaction = vi.spyOn(client, 'transaction').mockImplementation(async (mode: TransactionMode = 'write') => {
    const tx = await open(mode);
    const at = statements.push(0) - 1;
    const execute = tx.execute.bind(tx);
    vi.spyOn(tx, 'execute').mockImplementation((statement) => {
      statements[at] = (statements[at] ?? 0) + 1;
      return execute(statement);
    });
    return tx;
  });
  await newCourse(1);
  const started = performance.now();
  const course = await newCourse(300);
  const elapsed = performance.now() - started;
  transaction.mockRestore();
  expect(statements).toHaveLength(2);
  expect(statements[0]).toBeGreaterThan(2);
  expect(statements[1]).toBe(statements[0]);
  expect(elapsed).toBeLessThan(2000);
  expect((await lessons(course.id)).at(-1)).toMatchObject({ title: 'Lesson 300', position: 300 });
});
