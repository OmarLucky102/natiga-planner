import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestOf, Task } from '@life/contract';
import { startSignedIn, type TestServer } from './harness.js';

const MINUTE = 60_000;
const START = Date.parse('2027-01-06T10:00:00.000Z');
const minute = (n: number) => new Date(START + n * MINUTE).toISOString();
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

const add = (title: string, more: object = {}) => server.client.ok('createTask', { body: { title, ...more } });
const edit = (task: Task, body: RequestOf<'updateTask'>['body']) => server.client.ok('updateTask', { params: { id: task.id }, body });
const newProject = (name: string) => server.client.ok('createProject', { body: { name, kind: 'project' } });
const complete = (task: Task) => server.client.ok('completeTask', { params: { id: task.id } });
const titles = async (query: RequestOf<'listTasks'>['query'] = {}) => (await server.client.ok('listTasks', { query })).map((task) => task.title);

describe('adding', () => {
  it('needs only a title, and goes to the inbox', async () => {
    const task = await add('  Call the bank ');
    expect(task).toEqual({
      id: expect.any(String), title: 'Call the bank', url: null, hasNote: false,
      project: { id: expect.any(String), name: 'Miscellaneous', kind: 'project', isInbox: true, color: 'slate' },
      plannedDate: null, plannedTime: null, plannedMinutes: null, position: 1, priority: 'normal', labels: [], repeat: null, status: 'todo', completedAt: null,
      trackedSeconds: 0, runningSince: null, postponedCount: 0,
    });
  });

  it('keeps everything it is given', async () => {
    const project = await newProject('Site');
    const body = { note: 'Ask for Mona', url: 'https://example.test/a', plannedDate: '2027-01-06', plannedMinutes: 45, priority: 'high' as const };
    const task = await add('Call', { ...body, projectId: project.id });
    const { note, ...shown } = body;
    expect(task).toMatchObject({ ...shown, hasNote: true, project: { id: project.id } });
    expect(await server.client.ok('getTask', { params: { id: task.id } })).toMatchObject({ note, createdAt: minute(0), entries: [], postponements: [] });
  });

  it('refuses links that are not web pages', async () => {
    expect(await server.client.fail('createTask', { body: { title: 'Bad', url: 'javascript:alert(1)' } })).toBe('VALIDATION');
  });
});

describe('position', () => {
  it('is after the last task of the project, also after a deletion in the middle', async () => {
    const project = await newProject('Site');
    await add('Inbox task');
    const [first] = [await add('a', { projectId: project.id }), await add('b', { projectId: project.id })];
    await server.client.ok('deleteTask', { params: { id: first.id } });
    expect((await add('c', { projectId: project.id })).position).toBe(3);
  });

  it('is after the last task of the new project when a task moves, and unchanged when it does not', async () => {
    const project = await newProject('Site');
    for (const title of ['a', 'b']) await add(title, { projectId: project.id });
    const task = await add('From the inbox');
    await add('Later in the inbox');
    expect(await edit(task, { projectId: task.project.id, title: 'Same place' })).toMatchObject({ position: 1, title: 'Same place' });
    expect(await edit(task, { projectId: project.id })).toMatchObject({ position: 3, project: { id: project.id, isInbox: false } });
  });
});

describe('editing', () => {
  it('changes only what is sent, and null clears', async () => {
    const task = await add('Call', { note: 'Ask', url: 'https://example.test/', plannedDate: '2027-01-07', plannedMinutes: 30 });
    expect(await edit(task, { plannedMinutes: 60 })).toEqual({ ...task, plannedMinutes: 60 });
    const cleared = { note: null, url: null, plannedDate: null, plannedMinutes: null };
    expect(await edit(task, cleared)).toEqual({ ...task, url: null, plannedDate: null, plannedMinutes: null, hasNote: false });
  });

  it('corrects when a finished task was finished, up to now', async () => {
    const task = await add('Call');
    await complete(task);
    at(10);
    expect(await edit(task, { completedAt: minute(-300) })).toMatchObject({ status: 'done', completedAt: minute(-300) });
    expect(await edit(task, { completedAt: minute(10) })).toMatchObject({ completedAt: minute(10) });
  });

  it('refuses a finish time in the future or on a task that is not finished', async () => {
    const [open, done] = [await add('Open'), await add('Done')];
    await complete(done);
    for (const [task, completedAt] of [[open, minute(-5)], [done, minute(1)]] as const) {
      const response = await server.client.raw('updateTask', { params: { id: task.id }, body: { completedAt, title: 'Changed' } });
      expect(response.status).toBe(400);
      expect(Object.keys((await response.json()).error.fields)).toEqual(['completedAt']);
    }
    expect(await server.client.ok('listTasks', {})).toMatchObject([{ title: 'Open', completedAt: null }, { title: 'Done', completedAt: minute(0) }]);
  });
});

describe('lists', () => {
  it('come by project age, then position', async () => {
    at(1);
    const older = await newProject('Older');
    at(2);
    const newer = await newProject('Newer');
    await add('n1', { projectId: newer.id });
    await add('o1', { projectId: older.id });
    await add('n2', { projectId: newer.id });
    await add('inbox');
    expect(await titles()).toEqual(['inbox', 'o1', 'n1', 'n2']);
    expect(await titles({ projectId: newer.id })).toEqual(['n1', 'n2']);
    expect(await titles({ limit: 2 })).toEqual(['inbox', 'o1']);
  });

  it('can be only open or only finished tasks, the newest finished first', async () => {
    const [a, b, c] = [await add('a'), await add('b'), await add('c')];
    await add('d');
    for (const [i, task] of [b, a, c].entries()) {
      at(i + 1);
      await complete(task);
    }
    expect(await titles({ state: 'open' })).toEqual(['d']);
    expect(await titles({ state: 'done' })).toEqual(['c', 'a', 'b']);
    expect(await titles({ state: 'done', limit: 1 })).toEqual(['c']);
    expect(await titles({ state: 'all' })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('leave out unplanned tasks of paused and finished projects, unless one is asked for', async () => {
    const [paused, done] = [await newProject('Paused'), await newProject('Done')];
    for (const project of [paused, done]) await add(`In ${project.name}`, { projectId: project.id });
    await add('Unplanned');
    await add('Planned', { plannedDate: '2027-01-07' });
    await server.client.ok('updateProject', { params: { id: paused.id }, body: { status: 'paused' } });
    await server.client.ok('updateProject', { params: { id: done.id }, body: { status: 'done' } });
    expect(await titles({ scheduled: 'false' })).toEqual(['Unplanned']);
    expect(await titles({ scheduled: 'false', projectId: paused.id })).toEqual(['In Paused']);
    expect(await titles({ scheduled: 'true' })).toEqual(['Planned']);
    expect((await titles()).sort()).toEqual(['In Done', 'In Paused', 'Planned', 'Unplanned']);
  });

  it('tell an empty project from one that does not exist', async () => {
    const project = await newProject('Empty');
    expect(await titles({ projectId: project.id })).toEqual([]);
    await server.client.ok('deleteProject', { params: { id: project.id } });
    expect(await server.client.fail('listTasks', { query: { projectId: project.id } })).toBe('NOT_FOUND');
  });
});

it('shows sessions and postponements newest first', async () => {
  const task = await add('Write', { plannedDate: '2027-01-06' });
  await edit(task, { plannedDate: '2027-01-07' });
  await server.client.ok('startTask', { params: { id: task.id } });
  at(24 * 60);
  await server.client.ok('refresh');
  await server.client.ok('stopTask', { params: { id: task.id } });
  await edit(task, { plannedDate: null });
  at(24 * 60 + 5);
  await server.client.ok('startTask', { params: { id: task.id } });
  const detail = await server.client.ok('getTask', { params: { id: task.id } });
  expect(detail.entries.map((e) => [e.startedAt, e.endedAt])).toEqual([[minute(24 * 60 + 5), null], [minute(0), minute(24 * 60)]]);
  expect(detail.postponements).toEqual([
    { fromDate: '2027-01-07', toDate: null, createdAt: minute(24 * 60) },
    { fromDate: '2027-01-06', toDate: '2027-01-07', createdAt: minute(0) },
  ]);
});

it('deletes a task with its sessions and postponements, and nothing else', async () => {
  const [task, other] = [await add('Write', { plannedDate: '2027-01-06' }), await add('Other', { plannedDate: '2027-01-06' })];
  for (const { id } of [task, other]) {
    await server.client.ok('startTask', { params: { id } });
    await server.client.ok('updateTask', { params: { id }, body: { plannedDate: '2027-01-07' } });
  }
  await server.client.ok('deleteTask', { params: { id: task.id } });
  expect(await server.client.fail('getTask', { params: { id: task.id } })).toBe('NOT_FOUND');
  expect(await server.client.fail('deleteTask', { params: { id: task.id } })).toBe('NOT_FOUND');
  for (const table of ['time_entries', 'task_postponements']) {
    expect((await server.database.client.execute(`select task_id from ${table}`)).rows).toMatchObject([{ task_id: other.id }]);
  }
});
