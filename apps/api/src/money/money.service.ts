import { randomUUID } from 'node:crypto';
import { type LocalDate, type Money, type MoneyEntry, type MoneyKind, type MoneyMonth, payMonth, todayIn, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, sql } from 'drizzle-orm';
import { Database } from '../core/database.js';
import { ApiException, notFound, violates } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { moneyCategories, moneyEntries } from '../db/schema.js';

type EntryBody = InputOf<'createMoneyEntry'>['body'];
type CategoryBody = InputOf<'createMoneyCategory'>['body'];
type Sums = Pick<MoneyMonth, 'income' | 'spent' | 'saved' | 'invested'>;

const MONTHS_SHOWN = 12;
const entryColumns = {
  id: moneyEntries.id,
  kind: moneyEntries.kind,
  amount: moneyEntries.amount,
  date: moneyEntries.date,
  note: moneyEntries.note,
  categoryId: moneyEntries.categoryId,
};
const FIELD: Record<MoneyKind, keyof Sums> = { salary: 'income', income: 'income', expense: 'spent', saving: 'saved', investment: 'invested' };

const nothing = (): Sums => ({ income: 0, spent: 0, saved: 0, invested: 0 });
const leftOf = ({ income, spent, saved, invested }: Sums) => income - spent - saved - invested;

const ownEntry = (userId: string, id: string) => and(eq(moneyEntries.userId, userId), eq(moneyEntries.id, id));
const ownCategory = (userId: string, id: string) => and(eq(moneyCategories.userId, userId), eq(moneyCategories.id, id));

function noCategory(error: unknown): never {
  throw violates(error, 'FOREIGN KEY') ? notFound('Category') : error;
}
function nameTaken(error: unknown): never {
  throw violates(error, 'UNIQUE') ? new ApiException('CATEGORY_NAME_TAKEN', 'Another category has this name') : error;
}

@Injectable()
export class MoneyService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async month(user: User, date: LocalDate): Promise<Money> {
    const { db } = this.database;
    const month = payMonth(user.payDay, date);
    const mine = eq(moneyEntries.userId, user.id);
    const [days, entries, categories, salary] = await Promise.all([
      db
        .select({ date: moneyEntries.date, kind: moneyEntries.kind, amount: sql<number>`sum(${moneyEntries.amount})` })
        .from(moneyEntries)
        .where(mine)
        .groupBy(moneyEntries.date, moneyEntries.kind),
      db
        .select(entryColumns)
        .from(moneyEntries)
        .where(and(mine, between(moneyEntries.date, month.start, month.end)))
        .orderBy(desc(moneyEntries.date), desc(moneyEntries.createdAt), desc(moneyEntries.id)),
      db
        .select({ id: moneyCategories.id, name: moneyCategories.name, monthlyLimit: moneyCategories.monthlyLimit })
        .from(moneyCategories)
        .where(eq(moneyCategories.userId, user.id))
        .orderBy(asc(moneyCategories.sortOrder), asc(moneyCategories.name)),
      db
        .select({ amount: moneyEntries.amount })
        .from(moneyEntries)
        .where(and(mine, eq(moneyEntries.kind, 'salary')))
        .orderBy(desc(moneyEntries.date), desc(moneyEntries.createdAt))
        .limit(1),
    ]);

    const before = nothing();
    const now = nothing();
    const months = new Map<LocalDate, MoneyMonth>();
    for (const { date: day, kind, amount } of days) {
      const field = FIELD[kind];
      if (day < month.start) before[field] += amount;
      else if (day <= month.end) now[field] += amount;
      const its = payMonth(user.payDay, day);
      const sums = months.get(its.start) ?? { ...its, ...nothing() };
      sums[field] += amount;
      months.set(its.start, sums);
    }
    const spentOn = (id: string) => entries.reduce((sum, entry) => (entry.categoryId === id ? sum + entry.amount : sum), 0);

    return {
      ...month,
      ...now,
      today: todayIn(user.timeZone, new Date()),
      carried: leftOf(before),
      left: leftOf(before) + leftOf(now),
      hasSalary: entries.some((entry) => entry.kind === 'salary'),
      lastSalary: salary[0]?.amount ?? null,
      totals: { saved: before.saved + now.saved, invested: before.invested + now.invested },
      categories: categories.map((category) => ({ ...category, spent: spentOn(category.id) })),
      entries,
      months: [...months.values()].sort((a, b) => (a.start < b.start ? 1 : -1)).slice(0, MONTHS_SHOWN),
    };
  }

  create(userId: string, body: EntryBody): Promise<MoneyEntry> {
    const now = new Date();
    return this.database.write((tx) =>
      tx.insert(moneyEntries).values({ id: randomUUID(), userId, ...body, createdAt: now, updatedAt: now }).returning(entryColumns).get().catch(noCategory),
    );
  }

  async update(userId: string, id: string, body: EntryBody): Promise<MoneyEntry> {
    const entry = await this.database.write((tx) =>
      tx.update(moneyEntries).set({ ...body, updatedAt: new Date() }).where(ownEntry(userId, id)).returning(entryColumns).get().catch(noCategory),
    );
    if (!entry) throw notFound('Money entry');
    return entry;
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(moneyEntries).where(ownEntry(userId, id)).returning({ id: moneyEntries.id }));
    if (deleted.length === 0) throw notFound('Money entry');
  }

  async createCategory(userId: string, body: CategoryBody): Promise<void> {
    const now = new Date();
    const last = sql`(select coalesce(max(${moneyCategories.sortOrder}) + 1, 0) from ${moneyCategories} where ${moneyCategories.userId} = ${userId})`;
    await this.database.write((tx) =>
      tx.insert(moneyCategories).values({ id: randomUUID(), userId, ...body, sortOrder: last, createdAt: now, updatedAt: now }).catch(nameTaken),
    );
  }

  async updateCategory(userId: string, id: string, body: CategoryBody): Promise<void> {
    const updated = await this.database.write((tx) =>
      tx.update(moneyCategories).set({ ...body, updatedAt: new Date() }).where(ownCategory(userId, id)).returning({ id: moneyCategories.id }).catch(nameTaken),
    );
    if (updated.length === 0) throw notFound('Category');
  }

  /** What was spent on it stays, without a category. */
  async deleteCategory(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write(async (tx) => {
      await tx.update(moneyEntries).set({ categoryId: null }).where(and(eq(moneyEntries.userId, userId), eq(moneyEntries.categoryId, id)));
      return tx.delete(moneyCategories).where(ownCategory(userId, id)).returning({ id: moneyCategories.id });
    });
    if (deleted.length === 0) throw notFound('Category');
  }
}
