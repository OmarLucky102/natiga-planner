import type { Task } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

const NOW = Date.parse('2027-01-06T15:00:00.000Z');
/** Today at this clock time, in UTC. */
const t = (time: string) => `2027-01-06T${time}:00.000Z`;

let server: TestServer;
let task: Task;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
  task = await server.client.ok('createTask', { body: { title: 'Write' } });
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

const span = (from: string, to: string) => ({ startedAt: t(from), endedAt: t(to) });
const add = (from: string, to: string, id = task.id) => server.client.ok('createEntry', { params: { id }, body: span(from, to) });
const addFails = (from: string, to: string) => server.client.fail('createEntry', { params: { id: task.id }, body: span(from, to) });
const edit = (id: string, body: { startedAt?: string; endedAt?: string }) => server.client.ok('updateEntry', { params: { id }, body });
const editFails = (id: string, body: { startedAt?: string; endedAt?: string }) => server.client.fail('updateEntry', { params: { id }, body });
const detail = () => server.client.ok('getTask', { params: { id: task.id } });

/** The timer of a second task, running since this time today. */
async function runSince(time: string): Promise<{ taskId: string; entryId: string }> {
  const other = await server.client.ok('createTask', { body: { title: 'Running' } });
  vi.setSystemTime(Date.parse(t(time)));
  await server.client.ok('startTask', { params: { id: other.id } });
  vi.setSystemTime(NOW);
  const [entry] = (await server.client.ok('getTask', { params: { id: other.id } })).entries;
  if (!entry) throw new Error('No running session');
  return { taskId: other.id, entryId: entry.id };
}

describe('adding a session', () => {
  it('counts it, newest first', async () => {
    const early = await add('08:00', '08:30');
    const late = await add('09:00', '10:00');
    expect(early).toEqual({ id: expect.any(String), taskId: task.id, ...span('08:00', '08:30') });
    expect(await detail()).toMatchObject({ status: 'started', trackedSeconds: 5400, runningSince: null, entries: [late, early] });
  });

  it.each([
    ['its beginning', '09:30', '10:30'],
    ['its end', '10:30', '11:30'],
    ['its middle', '10:15', '10:45'],
    ['all of it', '09:00', '12:00'],
    ['exactly it', '10:00', '11:00'],
  ])('refuses one that covers %s of another, whatever its task', async (_, from, to) => {
    const other = await server.client.ok('createTask', { body: { title: 'Other' } });
    await add('10:00', '11:00', other.id);
    expect(await addFails(from, to)).toBe('ENTRY_OVERLAP');
    expect((await detail()).entries).toEqual([]);
  });

  it('allows ends that touch', async () => {
    await add('10:00', '11:00');
    await add('09:00', '10:00');
    await add('11:00', '12:00');
    expect((await detail()).trackedSeconds).toBe(3 * 3600);
  });

  it('counts the running session as taking everything after its start', async () => {
    await runSince('14:00');
    expect(await addFails('13:30', '14:01')).toBe('ENTRY_OVERLAP');
    expect(await addFails('14:30', '14:45')).toBe('ENTRY_OVERLAP');
    await add('13:30', '14:00');
  });

  it('refuses the future, up to now', async () => {
    expect(await addFails('14:30', '15:01')).toBe('ENTRY_IN_FUTURE');
    expect(await addFails('15:10', '15:20')).toBe('ENTRY_IN_FUTURE');
    await add('14:30', '15:00');
  });

  it('refuses one that ends before it starts', async () => {
    expect(await addFails('10:00', '09:00')).toBe('VALIDATION');
    expect(await addFails('10:00', '10:00')).toBe('VALIDATION');
  });
});

describe('correcting a session', () => {
  it('changes one end and keeps the other', async () => {
    const { id } = await add('10:00', '11:00');
    expect(await edit(id, { startedAt: t('09:30') })).toMatchObject(span('09:30', '11:00'));
    expect(await edit(id, { endedAt: t('10:30') })).toMatchObject(span('09:30', '10:30'));
    expect(await detail()).toMatchObject({ trackedSeconds: 3600, entries: [span('09:30', '10:30')] });
  });

  it('checks a changed end against the stored one', async () => {
    const { id } = await add('10:00', '11:00');
    for (const body of [{ startedAt: t('11:30') }, { startedAt: t('11:00') }, { endedAt: t('09:00') }]) {
      const response = await server.client.raw('updateEntry', { params: { id }, body });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION', fields: { endedAt: expect.any(String) } } });
    }
    expect((await detail()).entries).toMatchObject([span('10:00', '11:00')]);
  });

  it('refuses to cover a neighbour or the future', async () => {
    await add('09:00', '10:00');
    const { id } = await add('10:00', '11:00');
    expect(await editFails(id, { startedAt: t('09:59') })).toBe('ENTRY_OVERLAP');
    expect(await editFails(id, { endedAt: t('15:01') })).toBe('ENTRY_IN_FUTURE');
    await edit(id, { endedAt: t('15:00') });
  });

  it('refuses to reach into the running session', async () => {
    const { id } = await add('10:00', '11:00');
    await runSince('14:00');
    expect(await editFails(id, { endedAt: t('14:01') })).toBe('ENTRY_OVERLAP');
    await edit(id, { endedAt: t('14:00') });
  });
});

describe('the running session', () => {
  it('is closed at an earlier time when someone forgot to stop', async () => {
    const running = await runSince('09:00');
    expect(await edit(running.entryId, { endedAt: t('10:00') })).toMatchObject(span('09:00', '10:00'));
    expect(await server.client.ok('getTask', { params: { id: running.taskId } })).toMatchObject({ status: 'started', trackedSeconds: 3600, runningSince: null });
    // The time after it is free again.
    await add('10:00', '11:00');
    expect(await server.client.ok('startTask', { params: { id: task.id } })).toMatchObject({ status: 'running' });
  });

  it('keeps running when only its start is corrected', async () => {
    const running = await runSince('14:00');
    expect(await edit(running.entryId, { startedAt: t('13:00') })).toMatchObject({ startedAt: t('13:00'), endedAt: null });
    expect(await server.client.ok('getTask', { params: { id: running.taskId } })).toMatchObject({ status: 'running', runningSince: t('13:00') });
  });

  it('cannot start before the end of another session, or in the future, or end before it started', async () => {
    await add('10:00', '11:00');
    const { entryId } = await runSince('14:00');
    expect(await editFails(entryId, { startedAt: t('10:59') })).toBe('ENTRY_OVERLAP');
    // Even one that began and ended long after the new start.
    expect(await editFails(entryId, { startedAt: t('08:00') })).toBe('ENTRY_OVERLAP');
    expect(await editFails(entryId, { startedAt: t('15:01') })).toBe('ENTRY_IN_FUTURE');
    expect(await editFails(entryId, { endedAt: t('13:00') })).toBe('VALIDATION');
    await edit(entryId, { startedAt: t('11:00') });
  });

  it('stops the timer when it is deleted', async () => {
    const running = await runSince('14:00');
    await server.client.ok('deleteEntry', { params: { id: running.entryId } });
    expect(await server.client.ok('getTask', { params: { id: running.taskId } })).toMatchObject({ status: 'todo', entries: [] });
    expect(await server.client.fail('deleteEntry', { params: { id: running.entryId } })).toBe('NOT_FOUND');
  });
});
