import { type Found, MAX_FOUND_IDEAS, MAX_FOUND_TASKS, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import { Database } from '../core/database.js';
import { ideas, projects, tasks } from '../db/schema.js';
import { readIdeas } from '../ideas/idea.reader.js';
import { readProjects } from './project.reader.js';
import { excerptOf, plainSql, wordsOf } from './search-text.js';
import { readTasks } from './task.reader.js';

const STATUS_ORDER = ['active', 'paused', 'done'];

/** Every word is somewhere in the text. */
const hasAll = (words: string[], text: SQLWrapper): SQL | undefined => {
  const searched = plainSql(text);
  return and(...words.map((word) => sql`instr(${searched}, ${word}) > 0`));
};

@Injectable()
export class Search {
  constructor(@Inject(Database) private readonly database: Database) {}

  async find(user: User, typed: string): Promise<Found> {
    const { db } = this.database;
    const words = wordsOf(typed);
    if (words.length === 0) return { projects: [], tasks: [], ideas: [], more: false };

    // A line between the two, so that no word is found half in the title and half in the note.
    const [foundProjects, foundIdeas, matches] = await Promise.all([
      readProjects(db, user, hasAll(words, sql`${projects.name} || char(10) || coalesce(${projects.note}, '')`)),
      readIdeas(db, user.id, hasAll(words, ideas.text), MAX_FOUND_IDEAS),
      db
        .select({ id: tasks.id, title: tasks.title, note: tasks.note })
        .from(tasks)
        .where(and(eq(tasks.userId, user.id), hasAll(words, sql`${tasks.title} || char(10) || coalesce(${tasks.note}, '')`)))
        .orderBy(
          sql`${tasks.completedAt} is not null`,
          sql`not (${hasAll(words, tasks.title)})`,
          desc(sql`coalesce(${tasks.completedAt}, ${tasks.createdAt})`),
          asc(tasks.position),
          asc(tasks.id),
        )
        .limit(MAX_FOUND_TASKS + 1),
    ]);
    const listed = matches.slice(0, MAX_FOUND_TASKS);
    const read = listed.length === 0 ? [] : await readTasks(db, user.id, inArray(tasks.id, listed.map(({ id }) => id)));
    const byId = new Map(read.map((task) => [task.id, task]));

    return {
      projects: foundProjects
        .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))
        .map((project) => ({ project, excerpt: excerptOf(words, project.name, project.note) })),
      tasks: listed.flatMap(({ id, title, note }) => {
        const task = byId.get(id);
        return task ? [{ task, excerpt: excerptOf(words, title, note) }] : [];
      }),
      ideas: foundIdeas,
      more: matches.length > MAX_FOUND_TASKS,
    };
  }
}
