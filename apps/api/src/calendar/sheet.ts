import { randomUUID } from 'node:crypto';
import { addDays, type LocalDate, localDate, MAX_GOALS_IN_WEEK, startOfWeek, type User, type WeekGoal, type WeekSheet } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, count, eq, sql } from 'drizzle-orm';
import { Database, type Tx } from '../core/database.js';
import { notFound } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { DayIndex } from '../core/time.js';
import { dayPages, weekGoals, weekSheets } from '../db/schema.js';
import { invalid } from '../work/invalid.js';
import { CalendarReader } from './calendar.reader.js';
import { dayScores } from './days.js';

const goalColumns = {
  id: weekGoals.id, kind: weekGoals.kind, title: weekGoals.title, target: weekGoals.target, done: weekGoals.done, atMost: weekGoals.atMost,
};
const inOrder = [asc(weekGoals.position), asc(weekGoals.createdAt), asc(weekGoals.id)];
const ownGoal = (userId: string, id: string) => and(eq(weekGoals.userId, userId), eq(weekGoals.id, id));

/**
 * What was written for a week belongs to the day it began on. After the first day of the week is changed in Settings,
 * a week shows what was written for any week that began inside it, so nothing written is ever lost.
 */
const goalsOf = (userId: string, start: LocalDate) => and(eq(weekGoals.userId, userId), between(weekGoals.weekStart, start, addDays(start, 6)));
const sheetOf = (userId: string, start: LocalDate) => and(eq(weekSheets.userId, userId), between(weekSheets.weekStart, start, addDays(start, 6)));

@Injectable()
export class Sheets {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(CalendarReader) private readonly reader: CalendarReader,
  ) {}

  async read({ id: userId, timeZone, weekStart }: User, date: LocalDate): Promise<WeekSheet> {
    const { db } = this.database;
    const now = Date.now();
    const start = startOfWeek(date, weekStart);
    const before = addDays(start, -7);
    const week = new DayIndex(start, addDays(start, 6), timeZone);
    const [rows, pages, goals, sheet, lastSheet, lastGoals] = await Promise.all([
      this.reader.rows(userId, week),
      db.select().from(dayPages).where(and(eq(dayPages.userId, userId), between(dayPages.date, start, addDays(start, 6)))),
      db.select(goalColumns).from(weekGoals).where(goalsOf(userId, start)).orderBy(...inOrder),
      db.select().from(weekSheets).where(sheetOf(userId, start)).orderBy(asc(weekSheets.weekStart)).limit(1).get(),
      db.select({ lessons: weekSheets.lessons }).from(weekSheets).where(sheetOf(userId, before)).orderBy(asc(weekSheets.weekStart)).limit(1).get(),
      db.select({ goals: count() }).from(weekGoals).where(goalsOf(userId, before)).get(),
    ]);
    const today = localDate(now, timeZone);
    const scores = dayScores(week, rows);
    return {
      start,
      days: week.days.map(({ date: day }) => {
        const page = pages.find((each) => each.date === day);
        return { date: day, score: day > today ? null : scores.get(day) ?? null, water: page?.water ?? 0, note: page?.note ?? null };
      }),
      goals,
      gratitude: sheet?.gratitude ?? null,
      good: sheet?.good ?? null,
      bad: sheet?.bad ?? null,
      lessons: sheet?.lessons ?? null,
      before: { lessons: lastSheet?.lessons ?? null, goals: lastGoals?.goals ?? 0 },
    };
  }

  save({ id: userId, weekStart }: User, date: LocalDate, body: InputOf<'saveWeekSheet'>['body']): Promise<void> {
    const start = startOfWeek(date, weekStart);
    return this.database.write(async (tx) => {
      const there = await tx.select({ weekStart: weekSheets.weekStart }).from(weekSheets).where(sheetOf(userId, start)).orderBy(asc(weekSheets.weekStart)).limit(1).get();
      const changed = { ...written(body), updatedAt: new Date() };
      await tx
        .insert(weekSheets)
        .values({ userId, weekStart: there?.weekStart ?? start, ...changed })
        .onConflictDoUpdate({ target: [weekSheets.userId, weekSheets.weekStart], set: changed });
    });
  }

  saveDay(userId: string, date: LocalDate, body: InputOf<'saveDayPage'>['body']): Promise<void> {
    const changed = { ...written(body), updatedAt: new Date() };
    return this.database.write(async (tx) => {
      await tx.insert(dayPages).values({ userId, date, ...changed }).onConflictDoUpdate({ target: [dayPages.userId, dayPages.date], set: changed });
    });
  }

  createGoal({ id: userId, weekStart }: User, date: LocalDate, body: InputOf<'createWeekGoal'>['body']): Promise<WeekGoal> {
    const start = startOfWeek(date, weekStart);
    return this.database.write(async (tx) => {
      const [position] = await lastGoal(tx, userId, start);
      const now = new Date();
      return tx
        .insert(weekGoals)
        .values({ id: randomUUID(), userId, weekStart: start, ...body, position, createdAt: now, updatedAt: now })
        .returning(goalColumns)
        .get();
    });
  }

  /** The goals of the week before, to be done again. Those that are here already, by name, are left out. */
  repeatGoals({ id: userId, weekStart }: User, date: LocalDate): Promise<void> {
    const start = startOfWeek(date, weekStart);
    return this.database.write(async (tx) => {
      const last = await tx.select(goalColumns).from(weekGoals).where(goalsOf(userId, addDays(start, -7))).orderBy(...inOrder);
      const here = await tx.select({ title: weekGoals.title }).from(weekGoals).where(goalsOf(userId, start));
      const missing = last.filter(({ title }) => !here.some((goal) => goal.title === title));
      if (missing.length === 0) return;
      const [position] = await lastGoal(tx, userId, start, missing.length);
      const now = new Date();
      await tx.insert(weekGoals).values(
        missing.map(({ kind, title, target, atMost }, index) => ({
          id: randomUUID(), userId, weekStart: start, kind, title, target, atMost, position: position + index, createdAt: now, updatedAt: now,
        })),
      );
    });
  }

  async updateGoal(userId: string, id: string, { target, done, atMost, ...body }: InputOf<'updateWeekGoal'>['body']): Promise<WeekGoal> {
    // Never more done than there can be, whichever of the three changes.
    const most = sql`${target ?? weekGoals.target} + ${atMost === undefined ? weekGoals.atMost : Number(atMost)}`;
    const steps = { target, atMost, done: sql`min(${done ?? weekGoals.done}, ${most})` };
    const goal = await this.database.write((tx) =>
      tx.update(weekGoals).set({ ...body, ...steps, updatedAt: new Date() }).where(ownGoal(userId, id)).returning(goalColumns).get(),
    );
    if (!goal) throw notFound('Goal');
    return goal;
  }

  async deleteGoal(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(weekGoals).where(ownGoal(userId, id)).returning({ id: weekGoals.id }));
    if (deleted.length === 0) throw notFound('Goal');
  }
}

/** Emptied text is no text. */
const written = <Body extends Record<string, unknown>>(body: Body): Body =>
  Object.fromEntries(Object.entries(body).map(([name, value]) => [name, value === '' ? null : value])) as Body;

/** The position after the last goal of a week, if there is room for `more`. */
async function lastGoal(tx: Tx, userId: string, start: LocalDate, more = 1): Promise<[number]> {
  const found = await tx
    .select({ goals: count(), next: sql<number>`coalesce(max(${weekGoals.position}), 0) + 1` })
    .from(weekGoals)
    .where(goalsOf(userId, start))
    .get();
  if ((found?.goals ?? 0) + more > MAX_GOALS_IN_WEEK) throw invalid('title', `A week holds at most ${MAX_GOALS_IN_WEEK} goals`);
  return [found?.next ?? 1];
}
