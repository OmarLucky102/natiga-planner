import type { LocalDate, Task } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, count, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, lte, max, notInArray, or, type SQL, sql } from 'drizzle-orm';
import { Database } from '../core/database.js';
import { notFound } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import type { DayIndex } from '../core/time.js';
import { areas, projects, taskPostponements, taskRepeats, tasks, timeEntries } from '../db/schema.js';
import { readTasks } from '../work/task.reader.js';
import { dueSoon, type ProjectActivity, STUCK_AFTER_POSTPONEMENTS } from './attention.js';
import type { ProjectProgress } from './day-details.js';
import type { CalendarRows, FinishedRow, PlanRow, SessionRow } from './days.js';
import type { Gap } from './streaks.js';

export type WorkFilter = InputOf<'year'>['query'];

/** Below the length of any day: a shorter gap cannot leave out a whole one. */
const SHORT_GAP_MS = 20 * 60 * 60_000;

const taskOfEntry = and(eq(tasks.userId, timeEntries.userId), eq(tasks.id, timeEntries.taskId));

@Injectable()
export class CalendarReader {
  constructor(@Inject(Database) private readonly database: Database) {}

  async rows(userId: string, index: DayIndex, filter: WorkFilter = {}): Promise<CalendarRows> {
    const dates = index.days.map((day) => day.date);
    const [sessions, finished, plans] = await Promise.all([
      this.sessions(userId, index, filter),
      this.finished(userId, index, filter),
      this.plans(userId, dates[0] ?? '', dates.at(-1) ?? '', this.belongs(userId, filter)),
    ]);
    return { sessions, finished, plans };
  }

  private sessions(userId: string, { span }: DayIndex, filter: WorkFilter): Promise<SessionRow[]> {
    const { db } = this.database;
    const [start, end] = [new Date(span.start), new Date(span.end)];
    // Sessions never overlap, so of all the earlier ones only the last can reach into the range. Starting there
    // keeps the read inside the index on `started_at`.
    const lastBefore = db
      .select({ at: max(timeEntries.startedAt) })
      .from(timeEntries)
      .where(and(eq(timeEntries.userId, userId), lt(timeEntries.startedAt, start)));
    return db
      .select({ taskId: timeEntries.taskId, startedAt: timeEntries.startedAt, endedAt: timeEntries.endedAt })
      .from(timeEntries)
      .innerJoin(tasks, taskOfEntry)
      .where(
        and(
          eq(timeEntries.userId, userId),
          gte(timeEntries.startedAt, sql`coalesce(${lastBefore}, ${span.start})`),
          lt(timeEntries.startedAt, end),
          or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, start)),
          this.belongs(userId, filter),
        ),
      )
      .orderBy(asc(timeEntries.startedAt));
  }

  private finished(userId: string, { span }: DayIndex, filter: WorkFilter): Promise<FinishedRow[]> {
    return this.database.db
      .select({ taskId: tasks.id, completedAt: sql<Date>`${tasks.completedAt}`.mapWith(tasks.completedAt) })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          gte(tasks.completedAt, new Date(span.start)),
          lt(tasks.completedAt, new Date(span.end)),
          this.belongs(userId, filter),
        ),
      );
  }

  /** Without the open tasks of projects that are paused or done. */
  livePlans(userId: string, from: LocalDate, to: LocalDate): Promise<PlanRow[]> {
    const active = this.database.db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.userId, userId), eq(projects.status, 'active')));
    return this.plans(userId, from, to, or(isNotNull(tasks.completedAt), inArray(tasks.projectId, active)));
  }

  /** `where` is a condition on `tasks`. */
  private plans(userId: string, from: LocalDate, to: LocalDate, where?: SQL): Promise<PlanRow[]> {
    const { db } = this.database;
    return db
      .select({ taskId: tasks.id, date: sql<string>`${tasks.plannedDate}`, completedAt: tasks.completedAt })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), between(tasks.plannedDate, from, to), where))
      .unionAll(
        db
          .select({ taskId: tasks.id, date: sql<string>`${taskPostponements.fromDate}`, completedAt: tasks.completedAt })
          .from(taskPostponements)
          .innerJoin(tasks, and(eq(tasks.userId, taskPostponements.userId), eq(tasks.id, taskPostponements.taskId)))
          .where(and(eq(taskPostponements.userId, userId), between(taskPostponements.fromDate, from, to), where)),
      );
  }

  /**
   * The gaps in all activity before `instant`, newest first, leaving out those too short to matter. A streak can
   * be years long, so the database looks for its breaks instead of sending every session.
   */
  gapsBefore(userId: string, instant: number, now: number, filter: WorkFilter): Promise<Gap[]> {
    const belongs = this.belongs(userId, filter) ?? sql`true`;
    return this.database.db.all<Gap>(sql`
      select "from", "to" from (
        select "start" as "to", max("end") over (order by "start" rows between unbounded preceding and 1 preceding) as "from" from (
          select ${timeEntries.startedAt} as "start", coalesce(${timeEntries.endedAt}, ${now}) as "end"
          from ${timeEntries} inner join ${tasks} on ${taskOfEntry}
          where ${timeEntries.userId} = ${userId} and ${timeEntries.startedAt} < ${instant}
            and (${timeEntries.endedAt} is null or ${timeEntries.endedAt} > ${timeEntries.startedAt}) and ${belongs}
          union all
          select ${tasks.completedAt}, ${tasks.completedAt} + 1 from ${tasks}
          where ${tasks.userId} = ${userId} and ${tasks.completedAt} < ${instant} and ${belongs}
          union all
          select ${instant}, ${instant}
        )
      )
      where "from" is null or "to" - "from" >= ${SHORT_GAP_MS}
      order by "to" desc`);
  }

  /** How far along the projects of these tasks are. */
  projectProgress(userId: string, taskIds: string[]): Promise<ProjectProgress[]> {
    const { db } = this.database;
    const theirs = db.select({ id: tasks.projectId }).from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, taskIds)));
    return db
      .select({ projectId: tasks.projectId, totalTasks: count(), doneTasks: count(tasks.completedAt) })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), inArray(tasks.projectId, theirs)))
      .groupBy(tasks.projectId);
  }

  /** Open tasks of active projects that keep being postponed. */
  stuckTasks(userId: string): Promise<Task[]> {
    const { db } = this.database;
    const stuck = db
      .select({ id: taskPostponements.taskId })
      .from(taskPostponements)
      .where(eq(taskPostponements.userId, userId))
      .groupBy(taskPostponements.taskId)
      .having(gte(count(), STUCK_AFTER_POSTPONEMENTS));
    return readTasks(db, userId, and(isNull(tasks.completedAt), eq(projects.status, 'active'), inArray(tasks.id, stuck)));
  }

  /**
   * Open tasks without a day, of active projects that have begun, that are worth one: worked on already, of high
   * priority, or the first one of a project in `moving` that has no open task with a day.
   */
  waiting(userId: string, today: LocalDate, moving: string[], except: string[]): Promise<Task[]> {
    const { db } = this.database;
    const open = db
      .select({
        id: tasks.id,
        place: sql<number>`row_number() over (partition by ${tasks.projectId} order by ${tasks.position}, ${tasks.id})`.as('place'),
        planned: sql<number>`count(${tasks.plannedDate}) over (partition by ${tasks.projectId})`.as('planned'),
      })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.completedAt), inArray(tasks.projectId, moving)))
      .as('open');
    const nextOnes = db.select({ id: open.id }).from(open).where(and(eq(open.place, 1), eq(open.planned, 0)));
    const workedOn = db.select({ id: timeEntries.taskId }).from(timeEntries).where(and(eq(timeEntries.userId, userId), eq(timeEntries.taskId, tasks.id)));
    return readTasks(
      db,
      userId,
      and(
        isNull(tasks.completedAt),
        isNull(tasks.plannedDate),
        eq(projects.status, 'active'),
        or(isNull(projects.startDate), lte(projects.startDate, today)),
        notInArray(tasks.id, except),
        or(eq(tasks.priority, 'high'), exists(workedOn), inArray(tasks.id, nextOnes)),
      ),
    );
  }

  /** Open tasks of active projects that repeat and have a day, with the day of the rule that each stands for. */
  async repeating(userId: string): Promise<{ task: Task; date: LocalDate }[]> {
    const { db } = this.database;
    const [found, rules] = await Promise.all([
      readTasks(
        db,
        userId,
        and(isNotNull(taskRepeats.taskId), isNull(tasks.completedAt), isNotNull(tasks.plannedDate), eq(projects.status, 'active')),
      ),
      db.select({ id: taskRepeats.taskId, date: taskRepeats.date }).from(taskRepeats).where(eq(taskRepeats.userId, userId)),
    ]);
    const dates = new Map(rules.map(({ id, date }) => [id, date]));
    return found.map((task) => ({ task, date: dates.get(task.id) ?? '' }));
  }

  /** Active projects that have open tasks or are due soon, without the inbox, and when something last happened in each. */
  projectActivity(userId: string, now: number, today: LocalDate): Promise<ProjectActivity[]> {
    const ofProject = and(eq(tasks.userId, projects.userId), eq(tasks.projectId, projects.id));
    const openTasks = sql<number>`(select count(*) from ${tasks} where ${ofProject} and ${tasks.completedAt} is null)`;
    return this.database.db
      .select({
        project: { id: projects.id, name: projects.name, kind: projects.kind, isInbox: projects.isInbox, color: areas.color },
        createdAt: projects.createdAt,
        startDate: projects.startDate,
        dueDate: projects.dueDate,
        openTasks,
        lastSessionEnd: sql<number | null>`(select max(coalesce(${timeEntries.endedAt}, ${now})) from ${tasks} cross join ${timeEntries} on ${taskOfEntry} where ${ofProject})`,
        lastFinish: sql<number | null>`(select max(${tasks.completedAt}) from ${tasks} where ${ofProject})`,
      })
      .from(projects)
      .innerJoin(areas, and(eq(areas.userId, projects.userId), eq(areas.id, projects.areaId)))
      .where(
        and(
          eq(projects.userId, userId),
          eq(projects.status, 'active'),
          eq(projects.isInbox, false),
          or(lte(projects.dueDate, dueSoon(today)), sql`exists (select 1 from ${tasks} where ${ofProject} and ${tasks.completedAt} is null)`),
        ),
      )
      .orderBy(asc(projects.createdAt), asc(projects.id));
  }

  /** Fails when the filter names a project or an area that is not this user's. */
  async checkFilter(userId: string, { projectId, areaId }: WorkFilter): Promise<void> {
    const { db } = this.database;
    const [project, area] = await Promise.all([
      projectId && db.select({ id: projects.id }).from(projects).where(and(eq(projects.userId, userId), eq(projects.id, projectId))).get(),
      areaId && db.select({ id: areas.id }).from(areas).where(and(eq(areas.userId, userId), eq(areas.id, areaId))).get(),
    ]);
    if (projectId && !project) throw notFound('Project');
    if (areaId && !area) throw notFound('Area');
  }

  /** The condition on `tasks` that a filter means, or undefined for everything. */
  private belongs(userId: string, { projectId, kind, areaId }: WorkFilter): SQL | undefined {
    if (!projectId && !kind && !areaId) return undefined;
    const wanted = this.database.db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.userId, userId),
          projectId ? eq(projects.id, projectId) : undefined,
          kind ? eq(projects.kind, kind) : undefined,
          areaId ? eq(projects.areaId, areaId) : undefined,
        ),
      );
    return inArray(tasks.projectId, wanted);
  }
}
