import { randomUUID } from 'node:crypto';
import type { RouteName } from '@life/contract';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createAccount } from '../src/auth/new-account.js';
import { areas, labels, moneyCategories, moneyEntries, projectLabels, projects, taskLabels, taskPostponements, tasks, timeEntries } from '../src/db/schema.js';
import { startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
let theirs: { userId: string; area: string; project: string; task: string; entry: string; label: string; category: string; money: string };

/** A second account next to the signed-in one, with a course, a planned task, a running timer, a label and some spending. */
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
    const [label, category, money] = [randomUUID(), randomUUID(), randomUUID()];
    await tx.insert(labels).values({ id: label, userId, name: 'Secret label', color: 'pink', icon: 'tag', ...stamps });
    await tx.insert(taskLabels).values({ userId, taskId: task, labelId: label });
    await tx.insert(projectLabels).values({ userId, projectId: project, labelId: label });
    await tx.insert(moneyCategories).values({ id: category, userId, name: 'Secret category', sortOrder: 0, ...stamps });
    await tx.insert(moneyEntries).values({ id: money, userId, kind: 'expense', amount: 100, date: '2027-01-06', categoryId: category, ...stamps });
    return { userId, area: area.id, project, task, entry, label, category, money };
  });
});
afterEach(() => server.close());

const TABLES = [areas, projects, tasks, timeEntries, taskPostponements, labels, taskLabels, projectLabels, moneyCategories, moneyEntries];

async function everythingOfTheirs() {
  const { db } = server.database;
  const { userId } = theirs;
  return Promise.all(TABLES.map((table) => db.select().from(table).where(eq(table.userId, userId))));
}

it('answers 404 for every id of another account, and changes nothing there', async () => {
  const { client } = server;
  const mine = await client.ok('createProject', { body: { name: 'Mine', kind: 'course' } });
  const myTask = await client.ok('createTask', { body: { title: 'Mine' } });
  const spending = { kind: 'expense' as const, amount: 100, date: '2027-01-06', note: null, categoryId: null };
  const myMoney = await client.ok('createMoneyEntry', { body: spending });
  const before = await everythingOfTheirs();
  const [area, project, task, entry, label, category, money] =
    [theirs.area, theirs.project, theirs.task, theirs.entry, theirs.label, theirs.category, theirs.money].map((id) => ({ id }));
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
    ['updateLabel', { params: label, body: { name: 'Taken', color: 'blue', icon: 'star' } }],
    ['deleteLabel', { params: label }],
    ['updateMoneyCategory', { params: category, body: { name: 'Taken' } }],
    ['deleteMoneyCategory', { params: category }],
    ['updateMoneyEntry', { params: money, body: spending }],
    ['deleteMoneyEntry', { params: money }],
    // Their rows named inside a request about mine.
    ['createProject', { body: { name: 'x', kind: 'project', areaId: theirs.area } }],
    ['updateProject', { params: { id: mine.id }, body: { areaId: theirs.area } }],
    ['createTask', { body: { title: 'x', projectId: theirs.project } }],
    ['updateTask', { params: { id: myTask.id }, body: { projectId: theirs.project } }],
    ['moveTasks', { body: { taskIds: [myTask.id, theirs.task], toDate: null } }],
    ['orderTasks', { body: { taskIds: [myTask.id, theirs.task] } }],
    ['listTasks', { query: { projectId: theirs.project } }],
    ['updateTask', { params: { id: myTask.id }, body: { labelIds: [theirs.label] } }],
    ['updateProject', { params: { id: mine.id }, body: { labelIds: [theirs.label] } }],
    ['createMoneyEntry', { body: { ...spending, categoryId: theirs.category } }],
    ['updateMoneyEntry', { params: { id: myMoney.id }, body: { ...spending, categoryId: theirs.category } }],
  ];
  for (const [name, input] of attempts) expect(await client.fail(name, input), name).toBe('NOT_FOUND');

  expect(await everythingOfTheirs()).toEqual(before);
  expect(await client.ok('getProject', { params: { id: mine.id } })).toEqual(mine);
  expect(await client.ok('listTasks', {})).toEqual([myTask]);
  expect((await client.ok('money', { params: { date: '2027-01-06' } })).entries).toEqual([myMoney]);
});

it('keeps the two accounts apart in lists, counts and timers', async () => {
  const { client } = server;
  const before = await everythingOfTheirs();
  expect((await client.ok('listAreas')).map((area) => area.projectCount)).toEqual([1, 0, 0, 0]);
  expect((await client.ok('listProjects', {})).map((project) => project.name)).toEqual(['Miscellaneous']);
  expect(await client.ok('listTasks', {})).toEqual([]);
  expect(await client.ok('listTasks', { query: { labelId: theirs.label } })).toEqual([]);
  expect(await client.ok('listLabels')).toEqual([]);
  expect(await client.ok('search', { query: { q: 'secret' } })).toEqual({ projects: [], tasks: [], more: false });
  const money = await client.ok('money', { params: { date: '2027-01-06' } });
  expect(money).toMatchObject({ spent: 0, left: 0, entries: [], months: [] });
  expect(money.categories.map(({ name }) => name)).not.toContain('Secret category');
  // A name they use is still free for me.
  await client.ok('createLabel', { body: { name: 'Secret label', color: 'pink', icon: 'tag' } });
  await client.ok('createMoneyCategory', { body: { name: 'Secret category' } });

  // Their timer has been running for a minute: it neither blocks this session nor is stopped by mine.
  const task = await client.ok('createTask', { body: { title: 'Mine' } });
  const now = Date.now();
  await client.ok('createEntry', { params: { id: task.id }, body: { startedAt: new Date(now - 30_000).toISOString(), endedAt: new Date(now - 1000).toISOString() } });
  expect((await client.ok('startTask', { params: { id: task.id } })).status).toBe('running');
  expect(await everythingOfTheirs()).toEqual(before);
  expect((await client.ok('createTask', { body: { title: 'Second' } })).position).toBe(2);
});
