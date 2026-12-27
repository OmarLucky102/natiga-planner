import { addDays, type LocalDate, payMonth, type User } from '@life/contract';
import { and, between, desc, eq, isNotNull, max, sql } from 'drizzle-orm';
import type { Reader } from '../core/database.js';
import { moneyCategories, moneyEntries } from '../db/schema.js';

/** For how many days from payday a missing salary is asked about. */
const ASK_DAYS = 7;
/** The part of a limit from which on it is worth a warning. */
const NEAR_LIMIT = 0.8;

export interface MoneySigns {
  /** Payday was in the last days, and the salary that used to come is not written down yet. */
  salaryMissing: boolean;
  /** The category that is nearest to its limit this month, or furthest past it. */
  limit: { name: string; spent: number; monthlyLimit: number } | null;
}

/** What Money has to say today. Someone who never used it hears nothing. */
export async function moneySigns(reader: Reader, { id: userId, payDay }: User, today: LocalDate): Promise<MoneySigns> {
  const month = payMonth(payDay, today);
  const spent = sql<number>`sum(${moneyEntries.amount})`;
  const [salary, limits] = await Promise.all([
    reader
      .select({ last: max(moneyEntries.date) })
      .from(moneyEntries)
      .where(and(eq(moneyEntries.userId, userId), eq(moneyEntries.kind, 'salary'))),
    reader
      .select({ name: moneyCategories.name, monthlyLimit: sql<number>`${moneyCategories.monthlyLimit}`, spent })
      .from(moneyCategories)
      .innerJoin(moneyEntries, and(eq(moneyEntries.userId, moneyCategories.userId), eq(moneyEntries.categoryId, moneyCategories.id)))
      .where(
        and(eq(moneyCategories.userId, userId), isNotNull(moneyCategories.monthlyLimit), between(moneyEntries.date, month.start, month.end)),
      )
      .groupBy(moneyCategories.id)
      .having(sql`${spent} >= ${moneyCategories.monthlyLimit} * ${NEAR_LIMIT}`)
      .orderBy(desc(sql`${spent} * 1.0 / ${moneyCategories.monthlyLimit}`), moneyCategories.sortOrder)
      .limit(1),
  ]);
  const last = salary[0]?.last ?? null;
  return {
    salaryMissing: last !== null && last < month.start && today < addDays(month.start, ASK_DAYS),
    limit: limits[0] ?? null,
  };
}
