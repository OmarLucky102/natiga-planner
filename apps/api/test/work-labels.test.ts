import { randomUUID } from 'node:crypto';
import type { Label, RequestOf } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

/** Noon in Cairo on Wednesday 6 January 2027. */
const NOW = Date.parse('2027-01-06T10:00:00.000Z');
const TODAY = '2027-01-06';

let server: TestServer;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

const make = (name: string, more: Partial<Label> = {}) => server.client.ok('createLabel', { body: { name, color: 'pink', icon: 'tag', ...more } });
const addTask = (title: string, more: object = {}) => server.client.ok('createTask', { body: { title, ...more } });
const editTask = (task: { id: string }, body: RequestOf<'updateTask'>['body']) => server.client.ok('updateTask', { params: { id: task.id }, body });
const getTask = (task: { id: string }) => server.client.ok('getTask', { params: { id: task.id } });
const labelTask = (task: { id: string }, ...labels: Label[]) => editTask(task, { labelIds: labels.map(({ id }) => id) });
const titles = async (query: RequestOf<'listTasks'>['query']) => (await server.client.ok('listTasks', { query })).map(({ title }) => title);

describe('the labels', () => {
  it('are listed by name', async () => {
    expect(await server.client.ok('listLabels')).toEqual([]);
    const wait = await make('  Waiting ', { color: 'amber', icon: 'wait' });
    expect(wait).toEqual({ id: expect.any(String), name: 'Waiting', color: 'amber', icon: 'wait' });
    const call = await make('Call');
    expect(await server.client.ok('listLabels')).toEqual([call, wait]);
  });

  it('have a name of their own, and a known color and icon', async () => {
    const { client } = server;
    const good = { name: 'Call', color: 'pink', icon: 'tag' };
    const [call, wait] = [await make('Call'), await make('Waiting')];
    expect(await client.fail('createLabel', { body: good })).toBe('LABEL_NAME_TAKEN');
    expect(await client.fail('updateLabel', { params: { id: wait.id }, body: good })).toBe('LABEL_NAME_TAKEN');
    // Green means done, everywhere.
    for (const parts of [{ name: ' ' }, { name: 'x'.repeat(31) }, { color: 'green' }, { icon: 'skull' }]) {
      expect(await client.fail('createLabel', { body: { ...good, name: 'New', ...parts } }), JSON.stringify(parts)).toBe('VALIDATION');
    }
    expect(await client.ok('listLabels')).toEqual([call, wait]);
  });

  it('answer 404 once they are gone', async () => {
    const { client } = server;
    const { id, ...body } = await make('Call');
    await client.ok('deleteLabel', { params: { id } });
    expect(await client.fail('deleteLabel', { params: { id } })).toBe('NOT_FOUND');
    expect(await client.fail('updateLabel', { params: { id }, body })).toBe('NOT_FOUND');
  });
});

describe('on a task', () => {
  it('are exactly those that were sent last, each once and by name', async () => {
    const [wait, call] = [await make('Waiting'), await make('Call')];
    const task = await addTask('Bank');
    expect(task.labels).toEqual([]);
    expect((await labelTask(task, wait, call, wait)).labels).toEqual([call, wait]);
    expect((await editTask(task, { title: 'The bank' })).labels).toEqual([call, wait]);
    expect((await labelTask(task, wait)).labels).toEqual([wait]);
    expect((await getTask(task)).labels).toEqual([wait]);
    expect((await labelTask(task)).labels).toEqual([]);
  });

  it('come along on Today and in the week', async () => {
    const call = await make('Call');
    await labelTask(await addTask('Bank', { plannedDate: TODAY }), call);
    expect((await server.client.ok('today')).tasks[0]?.labels).toEqual([call]);
    const { days } = await server.client.ok('week', { params: { date: TODAY } });
    expect(days.find(({ date }) => date === TODAY)?.tasks[0]?.labels).toEqual([call]);
  });

  it('are refused together with the rest of the change when one does not exist', async () => {
    const { client } = server;
    const call = await make('Call');
    const task = await labelTask(await addTask('Bank'), call);
    const body = { title: 'Other', labelIds: [call.id, randomUUID()] };
    expect(await client.fail('updateTask', { params: { id: task.id }, body })).toBe('NOT_FOUND');
    expect(await client.fail('updateTask', { params: { id: task.id }, body: { labelIds: Array.from({ length: 21 }, () => call.id) } })).toBe('VALIDATION');
    expect(await getTask(task)).toMatchObject({ title: 'Bank', labels: [call] });
  });

  it('find it again, open or finished', async () => {
    const [call, wait] = [await make('Call'), await make('Waiting')];
    const [bank, mona] = [await addTask('Bank'), await addTask('Mona')];
    await addTask('Without');
    await labelTask(bank, call, wait);
    await labelTask(mona, call);
    await server.client.ok('completeTask', { params: { id: mona.id } });
    expect((await titles({ labelId: call.id })).sort()).toEqual(['Bank', 'Mona']);
    expect(await titles({ labelId: call.id, state: 'open' })).toEqual(['Bank']);
    expect(await titles({ labelId: call.id, state: 'done' })).toEqual(['Mona']);
    expect(await titles({ labelId: wait.id })).toEqual(['Bank']);
  });

  it('pass to the next one of a repeating task, and stay when that is taken back', async () => {
    const { client } = server;
    const [call, wait] = [await make('Call'), await make('Waiting')];
    const task = await addTask('Bank', { plannedDate: TODAY });
    await editTask(task, { repeat: { every: 'week', weekdays: [3] }, labelIds: [call.id, wait.id] });
    await client.ok('completeTask', { params: { id: task.id } });
    const [next, ...others] = await client.ok('listTasks', { query: { state: 'open' } });
    expect(others).toEqual([]);
    expect(next).toMatchObject({ plannedDate: '2027-01-13', labels: [call, wait] });
    expect((await getTask(task)).labels).toEqual([call, wait]);
    expect((await client.ok('reopenTask', { params: { id: task.id } })).labels).toEqual([call, wait]);
    expect(await titles({ labelId: call.id })).toEqual(['Bank']);
  });
});

it('go on projects and courses, and not from there on their tasks', async () => {
  const { client } = server;
  const [call, wait] = [await make('Call'), await make('Waiting')];
  const course = await client.ok('createProject', { body: { name: 'SQL', kind: 'course', lessonCount: 2 } });
  const params = { id: course.id };
  expect((await client.ok('updateProject', { params, body: { labelIds: [wait.id, call.id] } })).labels).toEqual([call, wait]);
  expect(await client.fail('updateProject', { params, body: { name: 'Other', labelIds: [randomUUID()] } })).toBe('NOT_FOUND');
  expect(await client.ok('getProject', { params })).toMatchObject({ name: 'SQL', labels: [call, wait] });
  expect((await client.ok('listProjects', { query: { kind: 'course' } }))[0]?.labels).toEqual([call, wait]);
  expect(await titles({ labelId: call.id })).toEqual([]);
  expect((await client.ok('updateProject', { params, body: { labelIds: [] } })).labels).toEqual([]);
});

it('changes everywhere at once, and is taken off everything when deleted', async () => {
  const { client } = server;
  const [call, wait] = [await make('Call'), await make('Waiting')];
  const task = await labelTask(await addTask('Bank'), call, wait);
  const project = await client.ok('createProject', { body: { name: 'Site', kind: 'project' } });
  await client.ok('updateProject', { params: { id: project.id }, body: { labelIds: [call.id] } });

  const phone = await client.ok('updateLabel', { params: { id: call.id }, body: { name: 'Phone', color: 'blue', icon: 'phone' } });
  expect(phone).toEqual({ id: call.id, name: 'Phone', color: 'blue', icon: 'phone' });
  expect((await getTask(task)).labels).toEqual([phone, wait]);
  expect((await client.ok('getProject', { params: { id: project.id } })).labels).toEqual([phone]);

  await client.ok('deleteLabel', { params: { id: call.id } });
  expect((await getTask(task)).labels).toEqual([wait]);
  expect((await client.ok('getProject', { params: { id: project.id } })).labels).toEqual([]);
  expect(await client.ok('listLabels')).toEqual([wait]);
});

it('stays when a task that has it is deleted', async () => {
  const call = await make('Call');
  const task = await labelTask(await addTask('Bank'), call);
  await server.client.ok('deleteTask', { params: { id: task.id } });
  expect(await server.client.ok('listLabels')).toEqual([call]);
  expect(await titles({ labelId: call.id })).toEqual([]);
});
