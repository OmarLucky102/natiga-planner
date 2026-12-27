import { randomUUID } from 'node:crypto';
import { addDays, type Task, zonedInstant } from '@life/contract';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { areas, projects, taskPostponements, tasks, timeEntries, users } from '../src/db/schema.js';
import { ACCOUNT, startSignedIn, type TestServer } from './harness.js';

const HOUR = 3600;
/** An instant from Cairo clock time, `2027-01-05 10:00`. */
const at = (local: string) => new Date(zonedInstant(local.slice(0, 10), local.slice(11), ACCOUNT.timeZone));
const iso = (local: string) => at(local).toISOString();
const titles = (list: Task[]) => list.map((task) => task.title);

interface Owner {
  userId: string;
  areaId: string;
  inboxId: string;
}
let server: TestServer;
let me: Owner;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: at('2027-01-01 12:00') });
  server = await startSignedIn();
  const [inbox] = await server.database.db.select().from(projects);
  if (!inbox) throw new Error('A new account has no inbox');
  me = { userId: inbox.userId, areaId: inbox.areaId, inboxId: inbox.id };
});
afterAll(async () => {
  vi.useRealTimers();
  await server.close();
});
beforeEach(() =>
  server.database.write(async (tx) => {
    await tx.delete(tasks);
    await tx.delete(projects).where(eq(projects.isInbox, false));
    await tx.update(users).set({ weekStart: 6 });
  }),
);

/** Sets the clock, and signs in again because the old access token does not fit the new time. */
async function itIsNow(local: string): Promise<void> {
  vi.setSystemTime(at(local));
  await server.client.ok('login', { body: { email: ACCOUNT.email, password: ACCOUNT.password } });
}

async function addProject(name: string, values: Partial<typeof projects.$inferInsert> = {}, owner = me): Promise<string> {
  const id = randomUUID();
  const createdAt = at('2026-01-01 12:00');
  await server.database.write((tx) =>
    tx.insert(projects).values({ id, userId: owner.userId, areaId: owner.areaId, kind: 'project', name, createdAt, updatedAt: createdAt, ...values }),
  );
  return id;
}

let position = 0;
interface TaskSetup {
  projectId?: string;
  planned?: string;
  finished?: string;
  /** Start and end; a missing end is the running session. */
  sessions?: [string, string?][];
  /** From and to. */
  postponed?: [string, string | null][];
}
async function addTask(title: string, { projectId, planned, finished, sessions = [], postponed = [] }: TaskSetup = {}, owner = me): Promise<string> {
  const id = randomUUID();
  const own = { userId: owner.userId, createdAt: at('2026-01-01 12:00') };
  await server.database.write(async (tx) => {
    await tx.insert(tasks).values({
      ...own, id, projectId: projectId ?? owner.inboxId, title, position: ++position, updatedAt: own.createdAt,
      plannedDate: planned ?? null, completedAt: finished ? at(finished) : null,
    });
    for (const [start, end] of sessions) {
      await tx.insert(timeEntries).values({ ...own, id: randomUUID(), taskId: id, startedAt: at(start), endedAt: end ? at(end) : null });
    }
    for (const [fromDate, toDate] of postponed) await tx.insert(taskPostponements).values({ ...own, id: randomUUID(), taskId: id, fromDate, toDate });
  });
  return id;
}

const day = (date: string) => server.client.ok('day', { params: { date } });
const week = (date: string) => server.client.ok('week', { params: { date } });
const year = (value: number, query: { kind?: 'project' | 'course'; projectId?: string; areaId?: string } = {}) =>
  server.client.ok('year', { params: { year: value }, query });
const yearDay = async (date: string, query = {}) => (await year(Number(date.slice(0, 4)), query)).days.find((d) => d.date === date);

describe('day', () => {
  it('groups the work by project, most time first, with sessions cut at midnight', async () => {
    await itIsNow('2027-01-06 12:00');
    const [small, big] = [await addProject('Small'), await addProject('Big', { kind: 'course' })];
    await addTask('Hour', { projectId: small, sessions: [['2027-01-05 10:00', '2027-01-05 11:00']] });
    await addTask('Half', { projectId: big, finished: '2027-01-05 12:00', sessions: [['2027-01-05 11:30', '2027-01-05 12:00']] });
    await addTask('Night', { projectId: big, sessions: [['2027-01-04 23:00', '2027-01-05 00:15'], ['2027-01-05 23:00', '2027-01-06 02:00']] });
    await addTask('Bill', { finished: '2027-01-05 09:00' });

    const result = await day('2027-01-05');
    expect(result).toMatchObject({ state: 'active', trackedSeconds: 2.75 * HOUR, doneCount: 2, plannedCount: 0, untouched: [] });
    expect(result.groups.map((group) => [group.project.name, group.trackedSeconds, group.tasks.map((task) => task.title)])).toEqual([
      ['Big', 1.75 * HOUR, ['Night', 'Half']],
      ['Small', HOUR, ['Hour']],
      ['Miscellaneous', 0, ['Bill']],
    ]);
    expect(result.groups[0]).toMatchObject({
      project: { kind: 'course', totalTasks: 2, doneTasks: 1 },
      tasks: [
        {
          status: 'started', doneThatDay: false, trackedSeconds: 1.25 * HOUR,
          sessions: [
            { startedAt: iso('2027-01-05 00:00'), endedAt: iso('2027-01-05 00:15') },
            { startedAt: iso('2027-01-05 23:00'), endedAt: iso('2027-01-06 00:00') },
          ],
        },
        { status: 'done', doneThatDay: true, trackedSeconds: 0.5 * HOUR },
      ],
    });
  });

  it('shows the running session as open only on the day it is still running', async () => {
    await itIsNow('2027-01-06 03:00');
    await addTask('Late work', { sessions: [['2027-01-05 22:00']] });
    const sessionsOn = async (date: string) => (await day(date)).groups[0]?.tasks[0]?.sessions;
    expect(await sessionsOn('2027-01-05')).toEqual([{ startedAt: iso('2027-01-05 22:00'), endedAt: iso('2027-01-06 00:00') }]);
    expect(await sessionsOn('2027-01-06')).toEqual([{ startedAt: iso('2027-01-06 00:00'), endedAt: null }]);
    expect(await day('2027-01-06')).toMatchObject({ state: 'active', trackedSeconds: 3 * HOUR });
    expect(await day('2027-01-07')).toMatchObject({ state: 'future', trackedSeconds: 0, groups: [] });
  });

  it('keeps a finish apart from work on another day', async () => {
    await itIsNow('2027-01-08 12:00');
    await addTask('Report', { finished: '2027-01-06 10:00', sessions: [['2027-01-05 10:00', '2027-01-05 11:00']] });
    expect((await day('2027-01-05')).groups[0]?.tasks).toMatchObject([{ status: 'done', doneThatDay: false }]);
    expect((await day('2027-01-06')).groups[0]?.tasks).toMatchObject([{ doneThatDay: true, trackedSeconds: 0, sessions: [] }]);
  });

  it('lists planned tasks nobody touched, with where they are now', async () => {
    await itIsNow('2027-01-08 12:00');
    await addTask('Still here', { planned: '2027-01-05' });
    await addTask('Moved on', { planned: '2027-01-09', postponed: [['2027-01-05', '2027-01-09']] });
    await addTask('Taken off', { postponed: [['2027-01-05', null]] });
    await addTask('Done later', { planned: '2027-01-05', finished: '2027-01-07 10:00' });
    await addTask('Done early', { planned: '2027-01-05', finished: '2027-01-04 10:00' });
    const missed = await day('2027-01-05');
    expect(missed).toMatchObject({ state: 'missed', plannedCount: 4, groups: [] });
    expect(missed.untouched.map((task) => [task.title, task.plannedDate])).toEqual([
      ['Still here', '2027-01-05'], ['Moved on', '2027-01-09'], ['Taken off', null], ['Done later', '2027-01-05'],
    ]);

    await addTask('Worked on', { planned: '2027-01-05', sessions: [['2027-01-05 10:00', '2027-01-05 11:00']] });
    const active = await day('2027-01-05');
    expect(active).toMatchObject({ state: 'active', plannedCount: 5 });
    expect(titles(active.untouched)).not.toContain('Worked on');
  });

  it('forgets a postponement that was undone', async () => {
    await itIsNow('2027-01-05 12:00');
    const id = await addTask('Back', { planned: '2027-01-06', postponed: [['2027-01-05', '2027-01-06']] });
    expect([(await day('2027-01-05')).plannedCount, (await day('2027-01-06')).plannedCount]).toEqual([1, 1]);
    await server.database.write(async (tx) => {
      await tx.delete(taskPostponements).where(eq(taskPostponements.taskId, id));
      await tx.update(tasks).set({ plannedDate: '2027-01-05' }).where(eq(tasks.id, id));
    });
    expect([(await day('2027-01-05')).plannedCount, (await day('2027-01-06')).plannedCount]).toEqual([1, 0]);
  });

  it('refuses years the calendar does not have', async () => {
    await itIsNow('2027-01-05 12:00');
    expect(await server.client.fail('day', { params: { date: '1999-12-31' } })).toBe('VALIDATION');
    expect(await server.client.fail('week', { params: { date: '2101-01-01' } })).toBe('VALIDATION');
  });
});

describe('week', () => {
  it.each([
    [6, '2026-12-26', '2027-01-01'],
    [0, '2026-12-27', '2027-01-02'],
    [1, '2026-12-28', '2027-01-03'],
  ])('that starts on weekday %i crosses the year', async (weekStart, start, end) => {
    await itIsNow('2027-01-01 12:00');
    await server.database.write((tx) => tx.update(users).set({ weekStart }));
    await addTask('Before', { sessions: [[`${addDays(start, -1)} 22:00`, `${start} 01:00`]] });
    await addTask('New year', { sessions: [['2026-12-31 23:00', '2027-01-01 02:00']] });
    const result = await week('2027-01-01');
    expect(result).toMatchObject({ start, end, today: '2027-01-01', totals: { trackedSeconds: 4 * HOUR } });
    expect(result.days.map((d) => d.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
    expect(result.days.filter((d) => d.trackedSeconds > 0).map((d) => [d.date, d.trackedSeconds])).toEqual([
      [start, HOUR], ['2026-12-31', HOUR], ['2027-01-01', 2 * HOUR],
    ]);
  });

  it('lists each task once: on its planned day, or where it was finished without one this week', async () => {
    await itIsNow('2027-01-08 12:00');
    await addTask('Planned', { planned: '2027-01-04' });
    await addTask('Finished on another day', { planned: '2027-01-04', finished: '2027-01-06 10:00' });
    await addTask('Finished without a plan', { finished: '2027-01-06 10:00' });
    await addTask('Planned for next week', { planned: '2027-01-10', finished: '2027-01-07 10:00' });
    await addTask('Moved away', { planned: '2027-01-11', postponed: [['2027-01-04', '2027-01-11']] });
    await addTask('Only worked on', { sessions: [['2027-01-05 10:00', '2027-01-05 11:00']] });
    const { days } = await week('2027-01-06');
    expect(Object.fromEntries(days.filter((d) => d.tasks.length > 0).map((d) => [d.date, titles(d.tasks)]))).toEqual({
      '2027-01-04': ['Planned', 'Finished on another day'],
      '2027-01-06': ['Finished without a plan'],
      '2027-01-07': ['Planned for next week'],
    });
    expect(days.find((d) => d.date === '2027-01-04')?.plannedCount).toBe(3);
  });

  it('counts planned and done tasks once, whatever was postponed inside or out of the week', async () => {
    await itIsNow('2027-01-12 12:00');
    // The week is Saturday 2 to Friday 8 January.
    await addTask('Inside twice, done', {
      planned: '2027-01-06', finished: '2027-01-06 10:00', postponed: [['2027-01-03', '2027-01-04'], ['2027-01-04', '2027-01-06']],
    });
    await addTask('Out of the week', { planned: '2027-01-10', postponed: [['2027-01-05', '2027-01-10']] });
    await addTask('Into the week, done', { planned: '2027-01-02', finished: '2027-01-02 10:00', postponed: [['2027-01-01', '2027-01-02']] });
    await addTask('Done after the week', { planned: '2027-01-08', finished: '2027-01-09 00:00' });
    await addTask('Done early in the week', { planned: '2027-01-08', finished: '2027-01-02 00:00' });
    await addTask('Done before the week', { planned: '2027-01-08', finished: '2027-01-01 23:59' });
    await addTask('Done without a plan', { finished: '2027-01-05 10:00' });
    expect((await week('2027-01-08')).totals).toMatchObject({ planned: 5, done: 3 });
  });
});

describe('year', () => {
  it('has every day in order, and 29 February in a leap year', async () => {
    await itIsNow('2028-03-01 12:00');
    await addTask('Leap', { sessions: [['2028-02-28 23:30', '2028-03-01 00:30']] });
    const leap = await year(2028);
    expect(leap.days).toHaveLength(366);
    expect([leap.days[0]?.date, leap.days[59]?.date, leap.days.at(-1)?.date]).toEqual(['2028-01-01', '2028-02-29', '2028-12-31']);
    expect(leap.days[59]).toMatchObject({ trackedSeconds: 24 * HOUR, state: 'active' });
    expect(leap.totals).toMatchObject({ trackedSeconds: 25 * HOUR, activeDays: 3, currentStreak: 3 });
    expect((await year(2027)).days).toHaveLength(365);
  });

  it('gives each year its side of a session over new year', async () => {
    await itIsNow('2027-01-05 12:00');
    await addTask('Party', { sessions: [['2026-12-31 22:00', '2027-01-01 03:00']] });
    expect((await year(2026)).totals.trackedSeconds).toBe(2 * HOUR);
    expect((await year(2027)).totals.trackedSeconds).toBe(3 * HOUR);
  });

  it('adds up the total before rounding, as the week does', async () => {
    await addTask('Short', { sessions: [4, 5, 6].map((day) => [`2027-01-0${day} 10:00`, `2027-01-0${day} 11:00`]) });
    await server.database.write((tx) => tx.update(timeEntries).set({ endedAt: sql`${timeEntries.endedAt} + 700` }));
    await itIsNow('2027-01-10 12:00');
    const [ofWeek, ofYear] = [await week('2027-01-05'), await year(2027)];
    expect(ofWeek.days.filter((d) => d.trackedSeconds > 0).map((d) => d.trackedSeconds)).toEqual([HOUR, HOUR, HOUR]);
    expect([ofWeek.totals.trackedSeconds, ofYear.totals.trackedSeconds]).toEqual([3 * HOUR + 2, 3 * HOUR + 2]);
  });

  it('adds up active and missed days', async () => {
    await itIsNow('2027-01-05 12:00');
    await addTask('Missed', { planned: '2027-01-02' });
    await addTask('Finished', { planned: '2027-01-03', finished: '2027-01-03 10:00' });
    await addTask('Today', { planned: '2027-01-05' });
    const { today, days, totals } = await year(2027);
    expect(today).toBe('2027-01-05');
    expect(days.slice(0, 6).map((d) => d.state)).toEqual(['rest', 'missed', 'active', 'rest', 'open', 'future']);
    expect(totals).toEqual({ trackedSeconds: 0, doneCount: 1, activeDays: 1, missedDays: 1, longestStreak: 1, currentStreak: 0 });
  });

  it('applies each filter to sessions, finished tasks and plans alike', async () => {
    await itIsNow('2027-01-10 12:00');
    const otherArea = (await server.client.ok('listAreas')).find((area) => area.id !== me.areaId)?.id;
    if (!otherArea) throw new Error('A new account has several areas');
    const project = await addProject('Project');
    const course = await addProject('Course', { kind: 'course', areaId: otherArea });
    for (const [projectId, start, end] of [[project, '10:00', '11:00'], [course, '11:00', '12:00']] as const) {
      await addTask('Session', { projectId, sessions: [[`2027-01-04 ${start}`, `2027-01-04 ${end}`]] });
      await addTask('Finished', { projectId, finished: '2027-01-05 10:00' });
      await addTask('Planned', { projectId, planned: '2027-01-06' });
      await addTask('Postponed', { projectId, planned: '2027-01-20', postponed: [['2027-01-06', '2027-01-20']] });
    }
    const seen = async (query: Parameters<typeof year>[1]) => {
      const { days, totals } = await year(2027, query);
      return [days[3]?.trackedSeconds, days[4]?.doneCount, days[5]?.plannedCount, totals.trackedSeconds, totals.doneCount];
    };
    const one = [HOUR, 1, 2, HOUR, 1];
    const both = [2 * HOUR, 2, 4, 2 * HOUR, 2];
    expect(await seen({})).toEqual(both);
    for (const query of [{ kind: 'project' }, { kind: 'course' }, { projectId: course }, { areaId: otherArea }, { kind: 'course', areaId: otherArea }] as const) {
      expect(await seen(query), JSON.stringify(query)).toEqual(one);
    }
    expect(await seen({ kind: 'project', projectId: course })).toEqual([0, 0, 0, 0, 0]);
  });

  it('counts a day as missed for a project although another one was worked on', async () => {
    await itIsNow('2027-01-10 12:00');
    const neglected = await addProject('Neglected');
    await addTask('Skipped', { projectId: neglected, planned: '2027-01-05' });
    await addTask('Other', { sessions: [['2027-01-05 10:00', '2027-01-05 11:00']] });
    expect(await yearDay('2027-01-05')).toMatchObject({ state: 'active' });
    expect(await yearDay('2027-01-05', { projectId: neglected })).toMatchObject({ state: 'missed' });
  });

  it('refuses a filter that names nothing', async () => {
    await itIsNow('2027-01-10 12:00');
    expect(await server.client.fail('year', { params: { year: 2027 }, query: { projectId: randomUUID() } })).toBe('NOT_FOUND');
    expect(await server.client.fail('year', { params: { year: 2027 }, query: { areaId: randomUUID() } })).toBe('NOT_FOUND');
  });
});

describe('streaks across 1 January', () => {
  /** An hour of work on each of these days. */
  const workOn = async (dates: string[], projectId?: string) => {
    for (const date of dates) await addTask(date, { projectId, sessions: [[`${date} 10:00`, `${date} 11:00`]] });
  };
  const streaks = async (value: number, query = {}) => {
    const { currentStreak, longestStreak } = (await year(value, query)).totals;
    return { currentStreak, longestStreak };
  };

  it('is alive on 1 January before anything is done', async () => {
    await itIsNow('2027-01-01 09:00');
    await workOn(['2026-12-27', '2026-12-29', '2026-12-30']);
    await addTask('Only finished', { finished: '2026-12-31 23:59' });
    expect(await streaks(2027)).toEqual({ currentStreak: 3, longestStreak: 3 });
    expect(await streaks(2026)).toEqual({ currentStreak: 0, longestStreak: 3 });
    expect(await streaks(2028)).toEqual({ currentStreak: 0, longestStreak: 0 });
  });

  it('goes on counting on 3 January', async () => {
    await itIsNow('2027-01-03 09:00');
    await workOn(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(await streaks(2027)).toEqual({ currentStreak: 4, longestStreak: 4 });
    await addTask('Now', { sessions: [['2027-01-03 08:00']] });
    expect(await streaks(2027)).toEqual({ currentStreak: 5, longestStreak: 5 });
  });

  it('is over after an empty 31 December', async () => {
    await itIsNow('2027-01-03 09:00');
    await workOn(['2026-12-28', '2026-12-29', '2026-12-30', '2027-01-01', '2027-01-02']);
    expect(await streaks(2027)).toEqual({ currentStreak: 2, longestStreak: 2 });
  });

  it('keeps the longest one apart from the current one', async () => {
    await itIsNow('2027-01-09 09:00');
    await workOn(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-06', '2027-01-08']);
    expect(await streaks(2027)).toEqual({ currentStreak: 1, longestStreak: 4 });
  });

  it('counts a session over midnight for both days', async () => {
    await itIsNow('2027-01-01 09:00');
    await addTask('Night', { sessions: [['2026-12-30 23:00', '2026-12-31 01:00']] });
    expect(await streaks(2027)).toEqual({ currentStreak: 2, longestStreak: 2 });
  });

  it('follows the filter', async () => {
    await itIsNow('2027-01-02 09:00');
    const course = await addProject('Course', { kind: 'course' });
    await workOn(['2026-12-29', '2026-12-30']);
    await addTask('Only finished', { finished: '2026-12-30 20:00' });
    await workOn(['2026-12-31', '2027-01-01'], course);
    expect(await streaks(2027)).toEqual({ currentStreak: 4, longestStreak: 4 });
    expect(await streaks(2027, { kind: 'course' })).toEqual({ currentStreak: 2, longestStreak: 2 });
    expect(await streaks(2027, { kind: 'project' })).toEqual({ currentStreak: 0, longestStreak: 0 });
  });
});

describe('today', () => {
  it('never repeats a task between the lists', async () => {
    await itIsNow('2027-01-06 12:00');
    const paused = await addProject('Paused', { status: 'paused' });
    await addTask('Planned today', { planned: '2027-01-06' });
    await addTask('Late', { planned: '2027-01-05' });
    await addTask('Later still', { planned: '2027-01-02' });
    await addTask('Late, worked on today', { planned: '2027-01-04', sessions: [['2027-01-06 09:00', '2027-01-06 10:00']] });
    await addTask('Late, finished today', { planned: '2027-01-04', finished: '2027-01-06 08:00' });
    await addTask('Late, finished before', { planned: '2027-01-04', finished: '2027-01-05 08:00' });
    await addTask('Late, paused project', { projectId: paused, planned: '2027-01-04' });
    await addTask('Late, running', { planned: '2027-01-03', sessions: [['2027-01-06 11:00']] });
    await addTask('Moved off today', { planned: '2027-01-09', postponed: [['2027-01-06', '2027-01-09']] });
    await addTask('Tomorrow', { planned: '2027-01-07' });

    const result = await server.client.ok('today');
    expect(result.date).toBe('2027-01-06');
    expect(titles(result.tasks)).toEqual(['Planned today', 'Late, worked on today', 'Late, finished today', 'Late, running']);
    expect(titles(result.overdue)).toEqual(['Later still', 'Late']);
    expect(result.running).toMatchObject({ title: 'Late, running', status: 'running', runningSince: iso('2027-01-06 11:00') });
    expect(result.summary).toEqual({ date: '2027-01-06', state: 'active', trackedSeconds: 2 * HOUR, doneCount: 1, plannedCount: 2 });
  });

  it('is open and empty at the start of a day, by the clock of the user', async () => {
    // Still 5 January in UTC.
    await itIsNow('2027-01-06 00:30');
    expect(await server.client.ok('today')).toEqual({
      date: '2027-01-06', running: null, tasks: [], overdue: [], attention: [], suggestions: [],
      summary: { date: '2027-01-06', state: 'open', trackedSeconds: 0, doneCount: 0, plannedCount: 0 },
    });
  });
});

describe('attention', () => {
  const attention = async () =>
    (await server.client.ok('today')).attention.map((item) => {
      if (item.type === 'weekBehind') return [item.type, item.weekStart, item.planned, item.done];
      if (item.type === 'due') return [item.type, item.project.name, item.dueDate, item.openTasks];
      if (item.type === 'idle') return [item.type, item.project.name, item.days];
      if (item.type === 'limit') return [item.type, item.name, item.spent, item.monthlyLimit];
      return 'task' in item ? [item.type, item.task.title] : [item.type];
    });
  /** Moved from day to day this many times, ending off the calendar. */
  const postponedTimes = (times: number): [string, string | null][] =>
    Array.from({ length: times }, (_, i) => [addDays('2027-01-04', i), i === times - 1 ? null : addDays('2027-01-04', i + 1)]);

  it('names open tasks of active projects postponed 3 times or more', async () => {
    await itIsNow('2027-02-10 12:00');
    const paused = await addProject('Paused', { status: 'paused' });
    await addTask('Twice', { postponed: postponedTimes(2) });
    await addTask('Three times', { postponed: postponedTimes(3) });
    await addTask('Four times', { postponed: postponedTimes(4) });
    await addTask('Finished', { finished: '2027-01-20 10:00', postponed: postponedTimes(5) });
    await addTask('Paused', { projectId: paused, postponed: postponedTimes(5) });
    expect(await attention()).toEqual([['postponed', 'Four times'], ['postponed', 'Three times']]);
  });

  it('names active projects with open tasks and nothing done for 10 days', async () => {
    await itIsNow('2027-02-20 12:00');
    const old = at('2027-01-01 12:00');
    const withOpenTask = async (name: string, values: Partial<typeof projects.$inferInsert>, setup: TaskSetup = {}) => {
      const projectId = await addProject(name, { createdAt: old, ...values });
      await addTask('Open', { projectId });
      await addTask('Work', { ...setup, projectId });
    };
    await withOpenTask('Never touched', {});
    await withOpenTask('Session 10 days ago', {}, { sessions: [['2027-02-10 10:00', '2027-02-10 11:00']] });
    await withOpenTask('Session 9 days ago', {}, { sessions: [['2027-02-11 10:00', '2027-02-11 11:00']] });
    await withOpenTask('Finish 11 days ago', {}, { finished: '2027-02-09 10:00' });
    await withOpenTask('Finish 9 days ago', {}, { finished: '2027-02-11 10:00' });
    await withOpenTask('Starts later', { startDate: '2027-03-01' });
    await withOpenTask('Paused', { status: 'paused' });
    await withOpenTask('Done', { status: 'done', completedAt: old });
    await addTask('Closed', { projectId: await addProject('All finished', { createdAt: old }), finished: '2027-01-02 10:00' });
    await addTask('In the inbox');
    expect(await attention()).toEqual([['idle', 'Never touched', 50], ['idle', 'Finish 11 days ago', 11], ['idle', 'Session 10 days ago', 10]]);
  });

  it('names active projects that are late or due within a week, with or without open tasks', async () => {
    await itIsNow('2027-02-20 23:30');
    const late = await addProject('Late', { dueDate: '2027-02-19' });
    await addTask('Open', { projectId: late });
    await addTask('Open too', { projectId: late });
    await addTask('Closed', { projectId: late, finished: '2027-02-01 10:00' });
    await addProject('Empty', { dueDate: '2027-02-27' });
    await addTask('Open', { projectId: await addProject('Later', { dueDate: '2027-02-28', createdAt: at('2027-02-19 12:00') }) });
    await addProject('Starts later', { startDate: '2027-02-21', dueDate: '2027-02-22' });
    await addProject('Paused', { status: 'paused', dueDate: '2027-02-19' });
    await addProject('Done', { status: 'done', completedAt: at('2027-02-10 12:00'), dueDate: '2027-02-19' });
    expect(await attention()).toEqual([['due', 'Late', '2027-02-19', 2], ['due', 'Empty', '2027-02-27', 0]]);
    // After midnight in Cairo, still 20 February in UTC.
    await itIsNow('2027-02-21 00:30');
    expect((await attention()).map(([, name]) => name)).toEqual(['Late', 'Starts later', 'Empty', 'Later']);
  });

  it('looks at the last full week, by the first day of the week', async () => {
    await itIsNow('2027-01-13 12:00');
    // Saturday weeks: 2 to 8 January. Monday weeks: 4 to 10 January.
    await addTask('A', { planned: '2027-01-02' });
    await addTask('B', { planned: '2027-02-01', postponed: [['2027-01-05', '2027-02-01']] });
    await addTask('C', { planned: '2027-01-06', finished: '2027-01-06 10:00' });
    await addTask('This week', { planned: '2027-01-12' });
    expect(await attention()).toEqual([['weekBehind', '2027-01-02', 3, 1]]);
    await server.database.write((tx) => tx.update(users).set({ weekStart: 1 }));
    expect(await attention()).toEqual([]);
    await addTask('D', { planned: '2027-01-10' });
    expect(await attention()).toEqual([['weekBehind', '2027-01-04', 3, 1]]);
  });

  it('leaves the unfinished tasks of paused and done projects out of the last week', async () => {
    await itIsNow('2027-01-13 12:00');
    const [paused, done] = [await addProject('Paused', { status: 'paused' }), await addProject('Done', { status: 'done', completedAt: at('2027-01-10 12:00') })];
    await addTask('A', { planned: '2027-01-03' });
    await addTask('B', { planned: '2027-01-04' });
    await addTask('Paused', { projectId: paused, planned: '2027-01-05' });
    await addTask('Done', { projectId: done, postponed: [['2027-01-05', null]] });
    expect(await attention()).toEqual([]);
    // The week itself still shows what was planned.
    expect((await week('2027-01-05')).totals).toMatchObject({ planned: 4, done: 0 });

    await addTask('Finished', { projectId: done, planned: '2027-01-06', finished: '2027-01-06 10:00' });
    expect(await attention()).toEqual([['weekBehind', '2027-01-02', 3, 1]]);
  });

  it('reports a long session of a paused project too, comes in order and stops at 5', async () => {
    await itIsNow('2027-02-20 12:00');
    const paused = await addProject('Paused', { status: 'paused' });
    await addTask('Forgotten', { projectId: paused, sessions: [['2027-02-20 07:59']] });
    for (const [name, created] of [['Newer', '2027-01-02 12:00'], ['Older', '2027-01-01 12:00']] as const) {
      await addTask('Open', { projectId: await addProject(name, { createdAt: at(created) }) });
    }
    await addTask('Stuck', { postponed: postponedTimes(3) });
    await addTask('Very stuck', { postponed: postponedTimes(6) });
    for (const title of ['A', 'B', 'C']) await addTask(title, { planned: '2027-02-15' });
    expect(await attention()).toEqual([
      ['longRunning', 'Forgotten'], ['postponed', 'Very stuck'], ['postponed', 'Stuck'], ['weekBehind', '2027-02-13', 3, 0], ['idle', 'Older', 50],
    ]);

    await server.database.write((tx) => tx.update(timeEntries).set({ startedAt: at('2027-02-20 08:00') }));
    expect((await attention())[0]).toEqual(['postponed', 'Very stuck']);
  });
});

it("never counts another user's data", async () => {
  await itIsNow('2027-01-13 12:00');
  await addTask('Mine', { planned: '2027-01-12', sessions: [['2027-01-13 10:00', '2027-01-13 11:00']] });
  // A streak that starts on 1 January, so that anything of theirs in December would make it longer.
  await addTask('Mine too', { finished: '2027-01-01 10:00' });
  const everything = async () => [await server.client.ok('today'), await day('2027-01-13'), await week('2027-01-13'), await year(2027), await year(2027, { kind: 'project' })];
  const before = await everything();

  const stranger: Owner = { userId: randomUUID(), areaId: randomUUID(), inboxId: randomUUID() };
  const stamps = { createdAt: at('2026-01-01 12:00'), updatedAt: at('2026-01-01 12:00') };
  await server.database.write(async (tx) => {
    await tx.insert(users).values({ ...stamps, id: stranger.userId, email: 'other@example.test', displayName: 'Other', passwordHash: '-', locale: 'en', timeZone: ACCOUNT.timeZone });
    await tx.insert(areas).values({ ...stamps, id: stranger.areaId, userId: stranger.userId, name: 'Theirs', color: 'pink', sortOrder: 0 });
    await tx.insert(projects).values({ ...stamps, id: stranger.inboxId, userId: stranger.userId, areaId: stranger.areaId, kind: 'project', name: 'Inbox', isInbox: true });
  });
  const theirProject = await addProject('Theirs', {}, stranger);
  await addTask('Running', { planned: '2027-01-13', sessions: [['2026-12-31 10:00', '2027-01-13 03:00'], ['2027-01-13 05:00']] }, stranger);
  await addTask('Finished', { finished: '2027-01-13 09:00' }, stranger);
  await addTask('Finished last year', { finished: '2026-12-31 09:00' }, stranger);
  await addTask('Stuck', { postponed: [['2027-01-04', '2027-01-05'], ['2027-01-05', '2027-01-13'], ['2027-01-13', null]] }, stranger);
  for (const title of ['A', 'B', 'C']) await addTask(title, { projectId: theirProject, planned: '2027-01-04' }, stranger);

  expect(await everything()).toEqual(before);
  expect(await server.client.fail('year', { params: { year: 2027 }, query: { projectId: theirProject } })).toBe('NOT_FOUND');
  expect(await server.client.fail('year', { params: { year: 2027 }, query: { areaId: stranger.areaId } })).toBe('NOT_FOUND');
});
