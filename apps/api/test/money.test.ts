import { randomUUID } from 'node:crypto';
import type { MoneyKind, RequestOf } from '@life/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

/** Noon in Cairo on 6 January 2027. The payday of a new account is the 26th. */
const NOW = Date.parse('2027-01-06T10:00:00.000Z');
const TODAY = '2027-01-06';
const JANUARY = { start: '2026-12-26', end: '2027-01-25' };
const FEBRUARY = { start: '2027-01-26', end: '2027-02-25' };

/** What a new account can spend on from the start. */
const USUAL = ['Food', 'Transport', 'Home and bills', 'Health', 'Going out', 'Shopping'];

let server: TestServer;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  server = await startSignedIn();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

type EntryBody = RequestOf<'createMoneyEntry'>['body'];

const add = (kind: MoneyKind, amount: number, date = TODAY, more: Partial<EntryBody> = {}) =>
  server.client.ok('createMoneyEntry', { body: { kind, amount, date, ...more } });
const month = (date = TODAY) => server.client.ok('money', { params: { date } });
/** The categories of a month that were added since. */
const added = async (date = TODAY) => (await month(date)).categories.slice(USUAL.length);
async function addCategory(name: string, monthlyLimit: number | null = null) {
  await server.client.ok('createMoneyCategory', { body: { name, monthlyLimit } });
  const category = (await month()).categories.find((each) => each.name === name);
  if (!category) throw new Error(`No category ${name}`);
  return category;
}

it('starts with an empty month and the usual categories, without limits', async () => {
  const { categories, ...rest } = await month();
  expect(categories).toEqual(USUAL.map((name) => ({ id: expect.any(String), name, monthlyLimit: null, spent: 0 })));
  expect(rest).toEqual({
    ...JANUARY, today: TODAY, income: 0, spent: 0, saved: 0, invested: 0, carried: 0, left: 0,
    hasSalary: false, lastSalary: null, totals: { saved: 0, invested: 0 }, entries: [], months: [],
  });
});

describe('what is left', () => {
  it('is what came in without what was spent, saved and invested', async () => {
    await add('salary', 1_000_000);
    await add('income', 50_050);
    await add('expense', 200_025);
    await add('saving', 100_000);
    await add('investment', 30_000);
    expect(await month()).toMatchObject({ income: 1_050_050, spent: 200_025, saved: 100_000, invested: 30_000, carried: 0, left: 720_025, hasSalary: true });
  });

  it('grows again by money taken back out of savings and investments', async () => {
    await add('salary', 100_000);
    await add('saving', 60_000);
    await add('saving', -20_000);
    await add('investment', -5000);
    expect(await month()).toMatchObject({ saved: 40_000, invested: -5000, left: 65_000, totals: { saved: 40_000, invested: -5000 } });
  });

  it('is carried into later months, over months without anything, but never into earlier ones', async () => {
    await add('salary', 100_000);
    await add('expense', 30_000);
    await add('saving', 10_000);
    await add('expense', 5000, '2027-03-26');
    expect(await month('2026-12-20')).toMatchObject({ carried: 0, left: 0, totals: { saved: 0 } });
    expect(await month(FEBRUARY.start)).toMatchObject({ income: 0, carried: 60_000, left: 60_000, totals: { saved: 10_000 } });
    expect(await month('2027-04-01')).toMatchObject({ carried: 60_000, spent: 5000, left: 55_000 });
  });

  it('is below zero after spending more than came in, and that is carried too', async () => {
    await add('expense', 40_000);
    expect((await month()).left).toBe(-40_000);
    await add('salary', 100_000, FEBRUARY.start);
    expect(await month(FEBRUARY.start)).toMatchObject({ carried: -40_000, left: 60_000 });
  });
});

describe('the month', () => {
  it('runs from payday to the day before the next, whichever of its days is asked for', async () => {
    for (const [date, amount] of [['2026-12-25', 1], [JANUARY.start, 10], [JANUARY.end, 100], [FEBRUARY.start, 1000]] as const) await add('expense', amount, date);
    for (const date of [JANUARY.start, TODAY, JANUARY.end]) expect(await month(date), date).toMatchObject({ ...JANUARY, spent: 110, carried: -1 });
    expect(await month(FEBRUARY.start)).toMatchObject({ ...FEBRUARY, spent: 1000, carried: -111 });
  });

  it('regroups the past when the payday changes', async () => {
    await add('salary', 100_000, '2026-12-26');
    await add('expense', 20_000, '2027-01-02');
    expect(await month()).toMatchObject({ income: 100_000, spent: 20_000, carried: 0, left: 80_000 });
    await server.client.ok('updateMe', { body: { payDay: 1 } });
    const january = await month();
    expect(january).toMatchObject({ start: '2027-01-01', end: '2027-01-31', income: 0, spent: 20_000, carried: 100_000, left: 80_000, hasSalary: false });
    expect(january.months.map(({ start }) => start)).toEqual(['2027-01-01', '2026-12-01']);
  });

  it('knows today by the time zone of the person', async () => {
    vi.setSystemTime('2027-01-06T22:30:00Z');
    await server.client.ok('refresh');
    expect((await month()).today).toBe('2027-01-07');
    await server.client.ok('updateMe', { body: { timeZone: 'UTC' } });
    expect((await month()).today).toBe(TODAY);
  });

  it('refuses a day that does not exist', async () => {
    expect(await server.client.fail('money', { params: { date: '2027-02-30' } })).toBe('VALIDATION');
  });
});

it('offers the latest salary again, by its day and not by when it was written down', async () => {
  await add('salary', 90_000);
  await add('salary', 80_000, '2026-11-26');
  expect(await month(FEBRUARY.start)).toMatchObject({ hasSalary: false, lastSalary: 90_000 });
});

it('compares the last twelve months that have anything, newest first', async () => {
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2025, i, 10)).toISOString().slice(0, 10));
  for (const [i, date] of days.entries()) await add('income', i + 1, date);
  await add('expense', 5, '2027-01-10');
  const { months } = await month();
  expect(months).toHaveLength(12);
  // Nothing happened between March 2026 and January 2027.
  expect(months[0]).toEqual({ ...JANUARY, income: 0, spent: 5, saved: 0, invested: 0 });
  expect(months[1]).toEqual({ start: '2026-01-26', end: '2026-02-25', income: 14, spent: 0, saved: 0, invested: 0 });
  expect(months.at(-1)).toMatchObject({ start: '2025-03-26', income: 4 });
});

describe('an entry', () => {
  it('is listed in its month only, newest day first and then the last one written', async () => {
    const first = await add('expense', 100, TODAY, { note: '  Novel ' });
    expect(first).toEqual({ id: expect.any(String), kind: 'expense', amount: 100, date: TODAY, note: 'Novel', categoryId: null });
    vi.setSystemTime(NOW + 1000);
    const second = await add('expense', 200);
    const newest = await add('expense', 300, '2027-01-07');
    await add('expense', 400, FEBRUARY.start);
    expect((await month()).entries).toEqual([newest, second, first]);
  });

  it('can be corrected in everything, also into another month', async () => {
    const books = await addCategory('Books');
    const entry = await add('expense', 100, TODAY, { note: 'Novel', categoryId: books.id });
    const body = { kind: 'saving' as const, amount: -250, date: FEBRUARY.start, note: null, categoryId: null };
    expect(await server.client.ok('updateMoneyEntry', { params: { id: entry.id }, body })).toEqual({ id: entry.id, ...body });
    expect(await month()).toMatchObject({ spent: 0, entries: [] });
    expect(await month(FEBRUARY.start)).toMatchObject({ saved: -250, left: 250 });
  });

  it('is gone from every sum once deleted', async () => {
    const { client } = server;
    const entry = await add('expense', 100);
    await client.ok('deleteMoneyEntry', { params: { id: entry.id } });
    expect(await month()).toMatchObject({ spent: 0, left: 0, entries: [], months: [] });
    expect(await client.fail('deleteMoneyEntry', { params: { id: entry.id } })).toBe('NOT_FOUND');
    expect(await client.fail('updateMoneyEntry', { params: { id: entry.id }, body: { kind: 'expense', amount: 1, date: TODAY } })).toBe('NOT_FOUND');
  });

  it('is refused when it makes no sense, on adding and on correcting', async () => {
    const { client } = server;
    const books = await addCategory('Books');
    const entry = await add('expense', 100);
    const good = { kind: 'expense', amount: 100, date: TODAY };
    const wrong = [
      { amount: 0 }, { amount: 1.5 }, { amount: -100 }, { amount: 1e12 }, { kind: 'salary', amount: -100 }, { kind: 'income', amount: -100 },
      { kind: 'gift' }, { date: '2027-02-30' }, { kind: 'saving', categoryId: books.id }, { note: 'x'.repeat(201) },
    ];
    for (const parts of wrong) {
      const body = { ...good, ...parts };
      expect(await client.fail('createMoneyEntry', { body }), JSON.stringify(parts)).toBe('VALIDATION');
      expect(await client.fail('updateMoneyEntry', { params: { id: entry.id }, body }), JSON.stringify(parts)).toBe('VALIDATION');
    }
    const unknown = { ...good, categoryId: randomUUID() };
    expect(await client.fail('createMoneyEntry', { body: unknown })).toBe('NOT_FOUND');
    expect(await client.fail('updateMoneyEntry', { params: { id: entry.id }, body: unknown })).toBe('NOT_FOUND');
    expect((await month()).entries).toEqual([entry]);
  });
});

describe('a category', () => {
  it('counts what was spent on it this month, in the order they were added', async () => {
    const [gifts, books] = [await addCategory('Gifts'), await addCategory('Books', 50_000)];
    await add('expense', 1000, TODAY, { categoryId: books.id });
    await add('expense', 60_000, JANUARY.end, { categoryId: books.id });
    await add('expense', 300);
    await add('expense', 700, FEBRUARY.start, { categoryId: books.id });
    // Past its limit, which only warns.
    expect((await month()).spent).toBe(61_300);
    expect(await added()).toEqual([
      { id: gifts.id, name: 'Gifts', monthlyLimit: null, spent: 0 },
      { id: books.id, name: 'Books', monthlyLimit: 50_000, spent: 61_000 },
    ]);
    expect((await added(FEBRUARY.start)).map(({ spent }) => spent)).toEqual([0, 700]);
  });

  it('can be renamed and get another limit, but not a name that is taken', async () => {
    const { client } = server;
    const [books, pets] = [await addCategory('Books', 100), await addCategory('Pets')];
    expect(await client.fail('createMoneyCategory', { body: { name: 'Books' } })).toBe('CATEGORY_NAME_TAKEN');
    expect(await client.fail('updateMoneyCategory', { params: { id: pets.id }, body: { name: 'Books' } })).toBe('CATEGORY_NAME_TAKEN');
    await client.ok('updateMoneyCategory', { params: { id: books.id }, body: { name: 'Books and courses', monthlyLimit: null } });
    await client.ok('updateMoneyCategory', { params: { id: pets.id }, body: { name: 'Pets', monthlyLimit: 900 } });
    expect(await added()).toEqual([
      { id: books.id, name: 'Books and courses', monthlyLimit: null, spent: 0 },
      { id: pets.id, name: 'Pets', monthlyLimit: 900, spent: 0 },
    ]);
    for (const body of [{ name: ' ' }, { name: 'x', monthlyLimit: 0 }, { name: 'x', monthlyLimit: 1.5 }]) {
      expect(await client.fail('createMoneyCategory', { body }), JSON.stringify(body)).toBe('VALIDATION');
    }
  });

  it('leaves its spending behind, without a category, when it is deleted', async () => {
    const { client } = server;
    const [books, pets] = [await addCategory('Books'), await addCategory('Pets')];
    const novel = await add('expense', 100, TODAY, { categoryId: books.id });
    const vet = await add('expense', 200, '2027-01-07', { categoryId: pets.id });
    await client.ok('deleteMoneyCategory', { params: { id: books.id } });
    expect(await month()).toMatchObject({ spent: 300, entries: [vet, { ...novel, categoryId: null }] });
    expect(await added()).toEqual([{ id: pets.id, name: 'Pets', monthlyLimit: null, spent: 200 }]);
    expect(await client.fail('deleteMoneyCategory', { params: { id: books.id } })).toBe('NOT_FOUND');
    expect(await client.fail('updateMoneyCategory', { params: { id: books.id }, body: { name: 'Books' } })).toBe('NOT_FOUND');
  });
});
