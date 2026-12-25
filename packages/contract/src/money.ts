import { z } from 'zod';
import { zId, zLocalDate } from './common.js';

/** What a movement of money was. Savings and investments leave what can be spent, but are still the person's. */
export const zMoneyKind = z.enum(['salary', 'income', 'expense', 'saving', 'investment']);
export type MoneyKind = z.infer<typeof zMoneyKind>;

/** Always whole hundredths (piastres), so that sums are exact. */
const zAmount = z.number().int().min(-1e11).max(1e11);
const zLimit = z.number().int().min(1).max(1e11).nullable();

export const zMoneyEntry = z.object({
  id: zId,
  kind: zMoneyKind,
  /** Below zero only for money taken back out of savings or investments. */
  amount: zAmount,
  date: zLocalDate,
  note: z.string().nullable(),
  /** Only expenses have one, and not all of them. */
  categoryId: zId.nullable(),
});
export type MoneyEntry = z.infer<typeof zMoneyEntry>;

export const zSaveMoneyEntry = z
  .object({
    kind: zMoneyKind,
    amount: zAmount.refine((amount) => amount !== 0, 'Zero is not an amount'),
    date: zLocalDate,
    note: z.string().trim().max(200).nullable().default(null),
    categoryId: zId.nullable().default(null),
  })
  .refine(({ kind, amount }) => amount > 0 || kind === 'saving' || kind === 'investment', { path: ['amount'], message: 'Cannot be below zero' })
  .refine(({ kind, categoryId }) => categoryId === null || kind === 'expense', { path: ['categoryId'], message: 'Only expenses have a category' });

export const zSaveMoneyCategory = z.object({
  name: z.string().trim().min(1).max(60),
  /** The most to spend on it in a month. */
  monthlyLimit: zLimit.default(null),
});

const zSums = z.object({
  /** Salary and any other income. */
  income: z.number().int(),
  spent: z.number().int(),
  saved: z.number().int(),
  invested: z.number().int(),
});

export const zMoneyCategory = z.object({ id: zId, name: z.string(), monthlyLimit: zLimit, spent: z.number().int() });
export type MoneyCategory = z.infer<typeof zMoneyCategory>;

const zMonth = zSums.extend({
  /** From payday to the day before the next one, included. */
  start: zLocalDate,
  end: zLocalDate,
});
export type MoneyMonth = z.infer<typeof zMonth>;

export const zMoney = zMonth.extend({
  today: zLocalDate,
  /** What was left from all the months before. */
  carried: z.number().int(),
  /** What can still be spent: carried and income, without what was spent, saved and invested. */
  left: z.number().int(),
  hasSalary: z.boolean(),
  /** The latest salary written down before, to offer it again. */
  lastSalary: z.number().int().nullable(),
  /** Everything saved and invested until the end of this month. */
  totals: z.object({ saved: z.number().int(), invested: z.number().int() }),
  /** In the order they were added, with what was spent on each this month. */
  categories: z.array(zMoneyCategory),
  /** Of this month, newest first. */
  entries: z.array(zMoneyEntry),
  /** The last twelve months that have anything, newest first. */
  months: z.array(zMonth),
});
export type Money = z.infer<typeof zMoney>;
