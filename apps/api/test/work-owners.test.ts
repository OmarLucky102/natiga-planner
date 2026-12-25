import { randomUUID } from 'node:crypto';
import type { RouteName } from '@life/contract';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createAccount } from '../src/auth/new-account.js';
import { areas, projects, taskPostponements, tasks, timeEntries } from '../src/db/schema.js';
import { startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
let theirs: { userId: string; area: string; project: string; task: string; entry: string };

/** A second account next to the signed-in one, with a course, a planned task and a running timer. */
beforeEach(async () => {
  server = await startSignedIn();
  theirs = await server.database.write(async (tx) => {
    const { id: userId } = await createAccount(tx, { email: 'you@example.test', passwordHash: 'none', displayName: 'You', locale: 'en', timeZone: 'UTC' });
    const area = await tx.select({ id: areas.id }).from(areas).where(eq(areas.userId, userId)).limit(1).get();
    if (!area) throw new Error('No area');
    const [project, task, entry] = [randomUUID(), randomUUID(), randomUUID()];
    const now = new Date();
    const stamps = { createdAt: now, updatedAt: now };
    await tx.insert(projects).values({ id: project, userId, areaId: area.id, kind: 'course', name: 'Secret course', ...stamps });
    await tx.insert(tasks).values({ id: task, userId, projectId: project, title: 'Secret', plannedDate: '2027-01-06', position: 1, ...stamps });
    await tx.insert(taskPostponements).values({ id: randomUUID(), userId, taskId: task, fromDate: '2027-01-05', toDate: '2027-01-06', createdAt: now });
    await tx.insert(timeEntries).values({ id: entry, userId, taskId: task, startedAt: new Date(now.getTime() - 60_000), createdAt: now });
    return { userId, area: area.id, project, task, entry };
  });
});
afterEach(() => server.close());

async function everythingOfTheirs() {
  const { db } = server.database;
  const { userId } = theirs;
  return Promise.all([areas, projects, tasks, timeEntries, taskPostponements].map((table) => db.select().from(table).where(eq(table.userId, userId))));
}

it('answers 404 for every id of another account, and changes nothing there', async () => {
  const { client } = server;
  const mine = await client.ok('createProject', { body: { name: 'Mine', kind: 'course' } });
  const myTask = await client.ok('createTask', { body: { title: 'Mine' } });
  const before = await everythingOfTheirs();
  const [area, project, task, entry] = [theirs.area, theirs.project, theirs.task, theirs.entry].map((id) => ({ id }));
  const session = { startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T11:00:00Z' };

  const attempts: [RouteName, { params?: object; query?: object; body?: object }][] = [
    ['updateArea', { params: area, body: { name: 'Taken' } }],
    ['deleteArea', { params: area }],
    ['getProject', { params: project }],
    ['updateProject', { params: project, body: { status: 'done' } }],
    ['deleteProject', { params: project }],
    ['addLessons', { params: project, body: { count: 1 } }],
    ['getTask', { params: task }],
    ['updateTask', { params: task, body: { title: 'Taken' } }],
    ['deleteTask', { params: task }],
    ['skipTask', { params: task }],
    ['startTask', { params: task }],
    ['stopTask', { params: task }],
    ['completeTask', { params: task }],
    ['reopenTask', { params: task }],
    ['createEntry', { params: task, body: session }],
    ['updateEntry', { params: entry, body: session }],
    ['deleteEntry', { params: entry }],
    // Their rows named inside a request about mine.
    ['createProject', { body: { name: 'x', kind: 'project', areaId: theirs.area } }],
    ['updateProject', { params: { id: mine.id }, body: { areaId: theirs.area } }],
    ['createTask', { body: { title: 'x', projectId: theirs.project } }],
    ['updateTask', { params: { id: myTask.id }, body: { projectId: theirs.project } }],
    ['moveTasks', { body: { taskIds: [myTask.id, theirs.task], toDate: null } }],
    ['orderTasks', { body: { taskIds: [myTask.id, theirs.task] } }],
    ['listTasks', { query: { projectId: theirs.project } }],
  ];
  for (const [name, input] of attempts) expect(await client.fail(name, input), name).toBe('NOT_FOUND');

  expect(await everythingOfTheirs()).toEqual(before);
  expect(await client.ok('getProject', { params: { id: mine.id } })).toEqual(mine);
  expect(await client.ok('listTasks', {})).toEqual([myTask]);
});

it('keeps the two accounts apart in lists, counts and timers', async () => {
  const { client } = server;
  const before = await everythingOfTheirs();
  expect((await client.ok('listAreas')).map((area) => area.projectCount)).toEqual([1, 0, 0, 0]);
  expect((await client.ok('listProjects', {})).map((project) => project.name)).toEqual(['Miscellaneous']);
  expect(await client.ok('listTasks', {})).toEqual([]);

  // Their timer has been running for a minute: it neither blocks this session nor is stopped by mine.
  const task = await client.ok('createTask', { body: { title: 'Mine' } });
  const now = Date.now();
  await client.ok('createEntry', { params: { id: task.id }, body: { startedAt: new Date(now - 30_000).toISOString(), endedAt: new Date(now - 1000).toISOString() } });
  expect((await client.ok('startTask', { params: { id: task.id } })).status).toBe('running');
  expect(await everythingOfTheirs()).toEqual(before);
  expect((await client.ok('createTask', { body: { title: 'Second' } })).position).toBe(2);
});
