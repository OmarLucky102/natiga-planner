import {
  addDays, type Day, type ExpectedTask, type LocalDate, localDate, repeatsOn, startOfWeek, type Task, type Today, type User, type Week, type Year,
} from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, eq, gte, inArray, isNull, lt, notInArray, or } from 'drizzle-orm';
import { Database } from '../core/database.js';
import { DayIndex } from '../core/time.js';
import { dayPages, projects, tasks } from '../db/schema.js';
import { inDayOrder, readTasks } from '../work/task.reader.js';
import { moneySigns } from '../money/money-signs.js';
import { attentionItems, isMoving } from './attention.js';
import { CalendarReader, type WorkFilter } from './calendar.reader.js';
import { dayDetails } from './day-details.js';
import { splitSession, summarizeDay, summarizeDays, trackedSeconds, weekProgress } from './days.js';
import { streakBefore, yearStreaks } from './streaks.js';
import { suggestTasks } from './suggestions.js';

@Injectable()
export class Calendar {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(CalendarReader) private readonly reader: CalendarReader,
  ) {}

  async today(user: User): Promise<Today> {
    const { id: userId, timeZone, weekStart, dayMinutes } = user;
    const { db } = this.database;
    const now = Date.now();
    const date = localDate(now, timeZone);
    const day = new DayIndex(date, date, timeZone);
    const lastWeekStart = addDays(startOfWeek(date, weekStart), -7);
    const lastWeek = new DayIndex(lastWeekStart, addDays(lastWeekStart, 6), timeZone);
    const [rows, lastWeekPlans, postponed, projectActivity, money] = await Promise.all([
      this.reader.rows(userId, day),
      this.reader.livePlans(userId, lastWeekStart, addDays(lastWeekStart, 6)),
      this.reader.stuckTasks(userId),
      this.reader.projectActivity(userId, now, date),
      moneySigns(db, user, date),
    ]);

    const workedOn = rows.sessions.filter((session) => !session.endedAt || splitSession(day, session, now).length > 0);
    const touched = [...new Set([...workedOn, ...rows.finished].map((row) => row.taskId))];
    const moving = projectActivity.filter((activity) => isMoving(activity, date, timeZone)).map(({ project }) => project.id);
    const [todayTasks, overdue, waiting] = await Promise.all([
      readTasks(db, userId, or(eq(tasks.plannedDate, date), inArray(tasks.id, touched)), { orderBy: inDayOrder }),
      readTasks(
        db,
        userId,
        and(isNull(tasks.completedAt), lt(tasks.plannedDate, date), eq(projects.status, 'active'), notInArray(tasks.id, touched)),
        { orderBy: [asc(tasks.plannedDate), ...inDayOrder] },
      ),
      this.reader.waiting(userId, date, moving, touched),
    ]);
    const running = todayTasks.find((task) => task.runningSince !== null) ?? null;
    const summary = summarizeDay(day, rows, now);
    const attention = attentionItems({
      now,
      timeZone,
      running,
      postponed,
      lastWeek: { weekStart: lastWeekStart, ...weekProgress(lastWeek, lastWeekPlans) },
      projects: projectActivity,
      money,
    });
    return {
      date,
      summary,
      running,
      tasks: todayTasks,
      overdue,
      attention,
      suggestions: suggestTasks({
        waiting,
        planned: todayTasks.filter((task) => task.status !== 'done' && (task.plannedDate === date || task.status === 'running')),
        hasLate: overdue.length > 0,
        attention,
        workedSeconds: summary.trackedSeconds,
        dayMinutes,
        secondsLeft: (day.span.end - now) / 1000,
      }),
    };
  }

  async day({ id: userId, timeZone }: User, date: LocalDate): Promise<Day> {
    const now = Date.now();
    const day = new DayIndex(date, date, timeZone);
    const [rows, page] = await Promise.all([
      this.reader.rows(userId, day),
      this.database.db.select({ note: dayPages.note }).from(dayPages).where(and(eq(dayPages.userId, userId), eq(dayPages.date, date))).get(),
    ]);
    const taskIds = [...new Set([...rows.sessions, ...rows.finished, ...rows.plans].map((row) => row.taskId))];
    const [dayTasks, progress] = await Promise.all([
      readTasks(this.database.db, userId, inArray(tasks.id, taskIds)),
      this.reader.projectProgress(userId, taskIds),
    ]);
    return { ...summarizeDay(day, rows, now), ...dayDetails(day, rows, dayTasks, progress, now), note: page?.note ?? null };
  }

  async week({ id: userId, timeZone, weekStart }: User, date: LocalDate): Promise<Week> {
    const now = Date.now();
    const start = startOfWeek(date, weekStart);
    const end = addDays(start, 6);
    const week = new DayIndex(start, end, timeZone);
    const today = localDate(now, timeZone);
    const [rows, repeating, weekTasks] = await Promise.all([
      this.reader.rows(userId, week),
      end > today ? this.reader.repeating(userId) : [],
      readTasks(
        this.database.db,
        userId,
        or(
          between(tasks.plannedDate, start, end),
          and(gte(tasks.completedAt, new Date(week.span.start)), lt(tasks.completedAt, new Date(week.span.end))),
        ),
        { orderBy: inDayOrder },
      ),
    ]);
    const listedOn = ({ plannedDate, completedAt }: Task) => {
      if (plannedDate && plannedDate >= start && plannedDate <= end) return plannedDate;
      return completedAt ? week.dateOf(Date.parse(completedAt)) : undefined;
    };
    // Not before the occurrence that is still to be done, wherever that was moved, nor today: finishing it leads past both.
    const expectedOn = (day: LocalDate): ExpectedTask[] =>
      repeating
        .filter(({ task, date }) => task.repeat && day > today && day > date && day > (task.plannedDate ?? '') && repeatsOn(task.repeat, day))
        .map(({ task: { id, title, project, priority, plannedMinutes } }) => ({ id, title, project, priority, plannedMinutes }));
    const days = summarizeDays(week, rows, now);
    return {
      start,
      end,
      today,
      days: days.map((day) => ({ ...day, tasks: weekTasks.filter((task) => listedOn(task) === day.date), expected: expectedOn(day.date) })),
      totals: { trackedSeconds: trackedSeconds(week, rows.sessions, now), ...weekProgress(week, rows.plans) },
    };
  }

  async year({ id: userId, timeZone }: User, year: number, filter: WorkFilter): Promise<Year> {
    const now = Date.now();
    const today = localDate(now, timeZone);
    const firstDay = `${year}-01-01`;
    const index = new DayIndex(firstDay, `${year}-12-31`, timeZone);
    const [rows, gaps] = await Promise.all([
      this.reader.rows(userId, index, filter),
      this.reader.gapsBefore(userId, index.span.start, now, filter),
      this.reader.checkFilter(userId, filter),
    ]);
    const days = summarizeDays(index, rows, now);
    return {
      year,
      today,
      days,
      totals: {
        trackedSeconds: trackedSeconds(index, rows.sessions, now),
        doneCount: days.reduce((total, day) => total + day.doneCount, 0),
        activeDays: days.filter((day) => day.state === 'active').length,
        missedDays: days.filter((day) => day.state === 'missed').length,
        ...yearStreaks(days, today, streakBefore(firstDay, gaps, timeZone)),
      },
    };
  }
}
