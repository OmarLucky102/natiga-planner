import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

/** 2027 to 2031: 8 tasks a day, 6 of them finished, 20 sessions a day, one postponement a day, 30 projects. */
const DAYS = 1826;
const FIRST_DAY = Date.UTC(2027, 0, 1, 6);

let server: TestServer;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2031, 11, 31, 16) });
  server = await startSignedIn();
  const count = (n: number) => sql`with recursive n(i) as (select 0 union all select i + 1 from n where i < ${n - 1})`;
  const id = (letter: 'a' | 'b' | 'c' | 'd', number: string) => sql.raw(`'${letter}0000000-0000-4000-8000-' || printf('%012d', ${number})`);
  await server.database.write(async (tx) => {
    await tx.run(sql`${count(30)} insert into projects (id, user_id, area_id, kind, name, created_at, updated_at)
      select ${id('a', 'i')}, a.user_id, a.id, iif(i % 3, 'project', 'course'), 'p' || i, ${FIRST_DAY}, ${FIRST_DAY} from n, areas a where a.sort_order = 0`);
    await tx.run(sql`${count(DAYS * 8)} insert into tasks (id, user_id, project_id, title, planned_date, position, completed_at, created_at, updated_at)
      select ${id('b', 'i')}, u.id, ${id('a', '(i / 8 + i) % 30')}, 't' || i, date('2027-01-01', '+' || (i / 8) || ' days'), i,
        iif(i % 8 < 6, ${FIRST_DAY} + (i / 8) * 86400000 + (i % 8) * 3600000, null), ${FIRST_DAY}, ${FIRST_DAY} from n, users u`);
    await tx.run(sql`${count(DAYS * 20)} insert into time_entries (id, user_id, task_id, started_at, ended_at, created_at)
      select ${id('c', 'i')}, u.id, ${id('b', '(i / 20) * 8 + i % 8')}, ${FIRST_DAY} + (i / 20) * 86400000 + (i % 20) * 1500000,
        ${FIRST_DAY} + (i / 20) * 86400000 + (i % 20) * 1500000 + 1200000, ${FIRST_DAY} from n, users u`);
    await tx.run(sql`${count(DAYS)} insert into task_postponements (id, user_id, task_id, from_date, to_date, created_at)
      select ${id('d', 'i')}, u.id, ${id('b', 'i * 8 + 7')}, date('2026-12-31', '+' || i || ' days'), date('2027-01-01', '+' || i || ' days'), ${FIRST_DAY} from n, users u`);
  });
});
afterAll(async () => {
  vi.useRealTimers();
  await server.close();
});

it('answers the fifth year of heavy use in well under a second', async () => {
  const load = () => server.client.ok('year', { params: { year: 2031 } });
  const { totals } = await load();
  expect(totals).toMatchObject({ trackedSeconds: 365 * 20 * 1200, doneCount: 365 * 6, activeDays: 365, currentStreak: DAYS });

  expect(await fastest(load)).toBeLessThan(600);
});

it('lists the projects after five years in under a second', async () => {
  const load = () => server.client.ok('listProjects', {});
  const listed = await load();
  expect(listed.reduce((total, project) => total + project.trackedSeconds, 0)).toBe(DAYS * 20 * 1200);
  expect(await fastest(load)).toBeLessThan(1000);
});

it('searches the tasks of five years in well under a second', async () => {
  // Every title has a "t", so all of them are found and put in order.
  const load = () => server.client.ok('search', { query: { q: 't' } });
  expect(await load()).toMatchObject({ more: true, projects: [] });
  expect(await fastest(load)).toBeLessThan(600);
});

/** In milliseconds, of 5 runs: the slower ones also measure what else this machine is doing. */
async function fastest(work: () => Promise<unknown>): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await work();
    times.push(performance.now() - start);
  }
  return Math.min(...times);
}
