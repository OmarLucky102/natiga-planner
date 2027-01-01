import { addDays, type Brain, type BrainDot, ideaName, localDate, MAX_BRAIN_TASKS, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, exists, isNotNull, or, sql } from 'drizzle-orm';
import { Database } from '../core/database.js';
import { areas, dayPages, ideaLinks, ideas, labels, projectLabels, projects, taskLabels, tasks, weekSheets } from '../db/schema.js';

/** Everything there is as dots, and what belongs together. Nothing of it is stored: it is read from the real relations. */
@Injectable()
export class Brains {
  constructor(@Inject(Database) private readonly database: Database) {}

  async read({ id: userId, timeZone }: User): Promise<Brain> {
    const { db } = this.database;
    const hasIdea = exists(db.select({ id: ideaLinks.id }).from(ideaLinks).where(and(eq(ideaLinks.userId, tasks.userId), eq(ideaLinks.taskId, tasks.id))));
    const [projectRows, taskRows, labelRows, onProjects, onTasks, ideaRows, linkRows, pages, sheets] = await Promise.all([
      db
        .select({ id: projects.id, name: projects.name, kind: projects.kind, status: projects.status, color: areas.color })
        .from(projects)
        .innerJoin(areas, and(eq(areas.userId, projects.userId), eq(areas.id, projects.areaId)))
        .where(eq(projects.userId, userId)),
      db
        .select({ id: tasks.id, title: tasks.title, projectId: tasks.projectId, completedAt: tasks.completedAt })
        .from(tasks)
        .where(eq(tasks.userId, userId))
        // Those with ideas first, then what moved last.
        .orderBy(desc(hasIdea), desc(sql`coalesce(${tasks.completedAt}, ${tasks.createdAt})`), tasks.position, tasks.id)
        .limit(MAX_BRAIN_TASKS + 1),
      db.select({ id: labels.id, name: labels.name, color: labels.color }).from(labels).where(eq(labels.userId, userId)),
      db.select({ from: projectLabels.projectId, to: projectLabels.labelId }).from(projectLabels).where(eq(projectLabels.userId, userId)),
      db.select({ from: taskLabels.taskId, to: taskLabels.labelId }).from(taskLabels).where(eq(taskLabels.userId, userId)),
      db.select({ id: ideas.id, text: ideas.text, date: ideas.date }).from(ideas).where(eq(ideas.userId, userId)),
      db.select().from(ideaLinks).where(eq(ideaLinks.userId, userId)),
      db.select({ date: dayPages.date }).from(dayPages).where(and(eq(dayPages.userId, userId), isNotNull(dayPages.note))),
      db
        .select({ start: weekSheets.weekStart })
        .from(weekSheets)
        .where(and(eq(weekSheets.userId, userId), or(isNotNull(weekSheets.gratitude), isNotNull(weekSheets.good), isNotNull(weekSheets.bad), isNotNull(weekSheets.lessons)))),
    ]);

    const drawn = taskRows.slice(0, MAX_BRAIN_TASKS);
    // Ids are unique across the tables, and dates never look like them. A week and its first day can share a date.
    const weekKey = (start: string) => `week ${start}`;
    const days = [...new Set([...ideaRows, ...pages].map(({ date }) => date))].sort();
    const dots = new Map<string, BrainDot>([
      ...projectRows.map(({ id, name, kind, color, status }) => [id, { kind, id, name, color, done: status === 'done' }] as const),
      ...drawn.map(({ id, title, completedAt }) => [id, { kind: 'task', id, name: title, color: null, done: completedAt !== null }] as const),
      ...labelRows.map(({ id, name, color }) => [id, { kind: 'label', id, name, color, done: false }] as const),
      ...ideaRows.map(({ id, text }) => [id, { kind: 'idea', id, name: ideaName(text), color: null, done: false }] as const),
      ...days.map((date) => [date, { kind: 'day', id: date, name: date, color: null, done: false }] as const),
      ...sheets.map(({ start }) => [weekKey(start), { kind: 'week', id: start, name: start, color: null, done: false }] as const),
    ]);

    const place = new Map([...dots.keys()].map((key, index) => [key, index]));
    const links = new Map<string, [number, number]>();
    /** Once for each pair, whichever way round, and only between dots that are there. */
    function join(one: string | null, other: string | null) {
      const a = one === null ? undefined : place.get(one);
      const b = other === null ? undefined : place.get(other);
      if (a === undefined || b === undefined) return;
      const pair: [number, number] = a < b ? [a, b] : [b, a];
      links.set(pair.join(' '), pair);
    }
    for (const { id, projectId, completedAt } of drawn) {
      join(id, projectId);
      if (completedAt) join(id, localDate(completedAt.getTime(), timeZone));
    }
    for (const { from, to } of [...onProjects, ...onTasks]) join(from, to);
    for (const { id, date } of ideaRows) join(id, date);
    for (const { ideaId, taskId, projectId, toIdeaId } of linkRows) join(ideaId, taskId ?? projectId ?? toIdeaId);
    for (const { start } of sheets) for (let day = 0; day < 7; day++) join(weekKey(start), addDays(start, day));

    return { dots: [...dots.values()], links: [...links.values()], more: taskRows.length > MAX_BRAIN_TASKS };
  }
}
