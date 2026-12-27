import type { Project, RequestOf } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

/** Noon in Cairo on 6 January 2027. */
const NOW = Date.parse('2027-01-06T10:00:00.000Z');
const [YESTERDAY, TODAY, TOMORROW] = ['2027-01-05', '2027-01-06', '2027-01-07'];
const DAY = 86_400_000;

let server: TestServer;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

async function goTo(instant: number) {
  vi.setSystemTime(instant);
  await server.client.ok('refresh');
}
const add = (body: Partial<RequestOf<'createProject'>['body']> = {}) => server.client.ok('createProject', { body: { name: 'Site', kind: 'project', ...body } });
const edit = (project: Project, body: RequestOf<'updateProject'>['body']) => server.client.ok('updateProject', { params: { id: project.id }, body });
const get = (project: Project) => server.client.ok('getProject', { params: { id: project.id } });
const addTask = (project: Project, title = 'Task', plannedDate: string | null = null) =>
  server.client.ok('createTask', { body: { title, projectId: project.id, plannedDate } });
const act = (action: 'start' | 'stop' | 'complete', task: { id: string }) => server.client.ok(`${action}Task`, { params: { id: task.id } });
const inbox = async () => {
  const project = (await server.client.ok('listProjects', {})).find((p) => p.isInbox);
  if (!project) throw new Error('No inbox');
  return project;
};

describe('adding', () => {
  it('needs a name and a kind, and goes to the first area on display', async () => {
    const { client } = server;
    expect(await add()).toEqual({
      id: expect.any(String), name: 'Site', kind: 'project', isInbox: false, color: 'slate', area: { id: expect.any(String), name: 'Personal', color: 'slate' },
      status: 'active', labels: [], note: null, url: null, startDate: null, dueDate: null, completedAt: null, createdAt: new Date(NOW).toISOString(),
      totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null,
    });
    const [personal] = await client.ok('listAreas');
    await client.ok('updateArea', { params: { id: personal?.id ?? '' }, body: { sortOrder: 9 } });
    expect((await add()).area.name).toBe('Work');
  });

  it('refuses a due date before the start, and an area that does not exist', async () => {
    const { client } = server;
    expect(await client.fail('createProject', { body: { name: 'x', kind: 'project', startDate: TOMORROW, dueDate: TODAY } })).toBe('VALIDATION');
    expect(await client.fail('createProject', { body: { name: 'x', kind: 'project', areaId: crypto.randomUUID() } })).toBe('NOT_FOUND');
    expect(await client.ok('listProjects', {})).toHaveLength(1);
  });
});

it('lists the oldest first, by kind and by status', async () => {
  const [site, course, old] = [await add(), await add({ name: 'Course', kind: 'course' }), await add({ name: 'Old' })];
  await edit(old, { status: 'done' });
  // Made at the same moment, so only their set is certain.
  const names = async (query: RequestOf<'listProjects'>['query'] = {}) => (await server.client.ok('listProjects', { query })).map((p) => p.name).sort();
  expect(await names()).toEqual(['Course', 'Miscellaneous', 'Old', 'Site']);
  expect(await names({ kind: 'course' })).toEqual([course.name]);
  expect(await names({ kind: 'project', status: 'active' })).toEqual(['Miscellaneous', site.name]);
  expect(await names({ status: 'done' })).toEqual(['Old']);
  await goTo(NOW + 1000);
  await add({ name: 'A newer one' });
  expect((await server.client.ok('listProjects', {})).at(-1)?.name).toBe('A newer one');
});

describe('progress', () => {
  it('counts tasks and closed sessions of this project only', async () => {
    const [site, other] = [await add(), await add({ name: 'Other' })];
    const [a, b] = [await addTask(site), await addTask(site)];
    await addTask(site);
    const elsewhere = await addTask(other);
    await act('start', a);
    vi.setSystemTime(NOW + 60_000);
    await act('start', b);
    vi.setSystemTime(NOW + 90_500);
    await act('complete', b);
    await act('start', elsewhere);
    vi.setSystemTime(NOW + 200_000);
    await act('start', a);
    vi.setSystemTime(NOW + 300_000);
    const progress = { totalTasks: 3, doneTasks: 1, trackedSeconds: 90, lastActivityDate: TODAY };
    expect(await get(site)).toMatchObject(progress);
    expect(await get(other)).toMatchObject({ totalTasks: 1, doneTasks: 0, trackedSeconds: 109, lastActivityDate: TODAY });
    expect(await inbox()).toMatchObject({ totalTasks: 0, doneTasks: 0, trackedSeconds: 0, lastActivityDate: null });
    expect(await server.client.ok('listProjects', {})).toContainEqual(await get(site));
  });

  it.each([
    ['a session that ends at midnight belongs to the day before', '2027-01-04T21:00:00Z', '2027-01-04T22:00:00Z', '2027-01-04'],
    ['a session that crosses midnight reaches the next day', '2027-01-04T21:00:00Z', '2027-01-04T22:00:01Z', '2027-01-05'],
  ])('finds the last local day: %s', async (_, startedAt, endedAt, expected) => {
    const site = await add();
    const task = await addTask(site);
    await server.client.ok('createEntry', { params: { id: task.id }, body: { startedAt: '2027-01-03T08:00:00Z', endedAt: '2027-01-03T09:00:00Z' } });
    await server.client.ok('createEntry', { params: { id: task.id }, body: { startedAt, endedAt } });
    expect((await get(site)).lastActivityDate).toBe(expected);
  });

  it('finds the last day by finish times too, and by a session that still runs', async () => {
    const site = await add();
    const [bill, long] = [await addTask(site), await addTask(site)];
    await act('complete', bill);
    await server.client.ok('updateTask', { params: { id: bill.id }, body: { completedAt: '2027-01-03T22:30:00Z' } });
    expect((await get(site)).lastActivityDate).toBe('2027-01-04');
    await act('start', long);
    await goTo(NOW + 3 * DAY);
    expect(await get(site)).toMatchObject({ lastActivityDate: '2027-01-09', trackedSeconds: 0 });
  });
});

describe('editing', () => {
  it('changes only what is sent, and null clears', async () => {
    const { client } = server;
    const work = (await client.ok('listAreas')).find((area) => area.name === 'Work');
    const site = await add({ note: 'Plan', url: 'https://example.test/', startDate: TODAY, dueDate: TOMORROW });
    expect(await edit(site, { name: 'Shop' })).toEqual({ ...site, name: 'Shop' });
    expect(await edit(site, { areaId: work?.id, note: null, url: null, startDate: null, dueDate: null })).toMatchObject({
      name: 'Shop', color: 'blue', area: { name: 'Work' }, note: null, url: null, startDate: null, dueDate: null,
    });
    expect(await client.fail('updateProject', { params: { id: site.id }, body: { areaId: crypto.randomUUID() } })).toBe('NOT_FOUND');
  });

  it('checks a changed date against the stored one', async () => {
    const site = await add({ startDate: YESTERDAY, dueDate: TODAY });
    for (const body of [{ startDate: TOMORROW }, { dueDate: '2027-01-04' }]) {
      const response = await server.client.raw('updateProject', { params: { id: site.id }, body: { ...body, name: 'Changed' } });
      expect(response.status).toBe(400);
      expect(Object.keys((await response.json()).error.fields)).toEqual(['dueDate']);
    }
    expect(await get(site)).toEqual(site);
    await edit(site, { startDate: TODAY });
    expect(await edit(site, { startDate: TOMORROW, dueDate: TOMORROW })).toMatchObject({ startDate: TOMORROW, dueDate: TOMORROW });
  });
});

describe('pausing and finishing', () => {
  it.each(['paused', 'done'] as const)('%s: stops the timer and clears the plans from today on', async (status) => {
    const [site, other] = [await add(), await add({ name: 'Other' })];
    const late = await addTask(site, 'late', TODAY);
    await goTo(NOW + DAY); // The 7th: "late" is a day behind.
    const tasks = {
      today: await addTask(site, 'today', TOMORROW),
      later: await addTask(site, 'later', '2027-01-20'),
      finished: await addTask(site, 'finished', TOMORROW),
      elsewhere: await addTask(other, 'elsewhere', TOMORROW),
    };
    await act('complete', tasks.finished);
    await act('start', tasks.today);
    vi.setSystemTime(NOW + DAY + 60_000);
    await edit(site, { status });

    const found = async (task: { id: string }) => {
      const { plannedDate, postponedCount, status: state, trackedSeconds } = await server.client.ok('getTask', { params: { id: task.id } });
      return [plannedDate, postponedCount, state, trackedSeconds];
    };
    expect(await found(late)).toEqual([TODAY, 0, 'todo', 0]);
    expect(await found(tasks.today)).toEqual([null, 0, 'started', 60]);
    expect(await found(tasks.later)).toEqual([null, 0, 'todo', 0]);
    expect(await found(tasks.finished)).toEqual([TOMORROW, 0, 'done', 0]);
    expect(await found(tasks.elsewhere)).toEqual([TOMORROW, 0, 'todo', 0]);
  });

  it('leaves the timer of another project running', async () => {
    const [site, other] = [await add(), await add({ name: 'Other' })];
    const running = await addTask(other);
    await act('start', running);
    await edit(site, { status: 'paused' });
    expect(await server.client.ok('getTask', { params: { id: running.id } })).toMatchObject({ status: 'running' });
  });

  it('keeps the first finish time, and clears it on leaving "done"', async () => {
    const site = await add();
    const finishedAt = new Date(NOW).toISOString();
    expect(await edit(site, { status: 'done' })).toMatchObject({ status: 'done', completedAt: finishedAt });
    vi.setSystemTime(NOW + 60_000);
    expect(await edit(site, { status: 'done', name: 'Renamed' })).toMatchObject({ name: 'Renamed', completedAt: finishedAt });
    expect(await edit(site, { status: 'paused' })).toMatchObject({ status: 'paused', completedAt: null });
    expect(await edit(site, { status: 'done' })).toMatchObject({ completedAt: new Date(NOW + 60_000).toISOString() });
    expect(await edit(site, { status: 'active' })).toMatchObject({ status: 'active', completedAt: null });
  });

  it('happens once: later edits of a paused project leave its plans alone', async () => {
    const site = await add();
    await edit(site, { status: 'paused' });
    const task = await addTask(site, 'Planned after pausing', TOMORROW);
    await edit(site, { status: 'paused', name: 'Renamed' });
    expect(await server.client.ok('getTask', { params: { id: task.id } })).toMatchObject({ plannedDate: TOMORROW });
  });
});

describe('the inbox', () => {
  it('can be renamed and moved to another area', async () => {
    const work = (await server.client.ok('listAreas')).find((area) => area.name === 'Work');
    expect(await edit(await inbox(), { name: 'Odds and ends', areaId: work?.id, status: 'active' })).toMatchObject({ name: 'Odds and ends', isInbox: true, area: { name: 'Work' } });
    expect((await server.client.ok('createTask', { body: { title: 'New' } })).project).toMatchObject({ name: 'Odds and ends', color: 'blue' });
  });

  it('cannot be deleted, paused or finished', async () => {
    const before = await inbox();
    const params = { id: before.id };
    expect(await server.client.fail('deleteProject', { params })).toBe('INBOX_PROTECTED');
    for (const status of ['paused', 'done']) {
      expect(await server.client.fail('updateProject', { params, body: { status, name: 'Changed' } })).toBe('INBOX_PROTECTED');
    }
    expect(await inbox()).toEqual(before);
  });
});

it('deletes a project with its tasks, sessions and postponements, and nothing else', async () => {
  const [site, other] = [await add(), await add({ name: 'Other' })];
  const [task, kept] = [await addTask(site, 'Gone', TODAY), await addTask(other, 'Kept', TODAY)];
  for (const { id } of [task, kept]) {
    await act('start', { id });
    await server.client.ok('updateTask', { params: { id }, body: { plannedDate: TOMORROW } });
  }
  await server.client.ok('deleteProject', { params: { id: site.id } });
  expect(await server.client.fail('getProject', { params: { id: site.id } })).toBe('NOT_FOUND');
  expect(await server.client.fail('deleteProject', { params: { id: site.id } })).toBe('NOT_FOUND');
  expect((await server.client.ok('listTasks', {})).map((t) => t.title)).toEqual(['Kept']);
  for (const table of ['time_entries', 'task_postponements']) {
    expect((await server.database.client.execute(`select task_id from ${table}`)).rows).toMatchObject([{ task_id: kept.id }]);
  }
});
