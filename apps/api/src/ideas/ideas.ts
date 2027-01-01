import { randomUUID } from 'node:crypto';
import { type Idea, type IdeaTarget, MAX_LISTED_IDEAS, todayIn, type User } from '@life/contract';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, inArray, or } from 'drizzle-orm';
import { Database, type Reader, type Tx } from '../core/database.js';
import { notFound, violates } from '../core/errors.js';
import type { InputOf } from '../core/http.js';
import { ideaLinks, ideas, tasks } from '../db/schema.js';
import { invalid } from '../work/invalid.js';
import { readIdeas } from './idea.reader.js';

const ownIdea = (userId: string, id: string) => and(eq(ideas.userId, userId), eq(ideas.id, id));

async function oneIdea(reader: Reader, userId: string, id: string): Promise<Idea> {
  const [idea] = await readIdeas(reader, userId, eq(ideas.id, id), 1);
  if (!idea) throw notFound('Idea');
  return idea;
}

async function setLinks(tx: Tx, userId: string, ideaId: string, links: IdeaTarget[]): Promise<void> {
  if (links.some(({ kind, id }) => kind === 'idea' && id === ideaId)) throw invalid('links', 'An idea cannot link to itself');
  await tx.delete(ideaLinks).where(and(eq(ideaLinks.userId, userId), eq(ideaLinks.ideaId, ideaId)));
  const once = [...new Map(links.map((link) => [`${link.kind} ${link.id}`, link])).values()];
  if (once.length === 0) return;
  await tx
    .insert(ideaLinks)
    .values(once.map(({ kind, id }) => ({
      id: randomUUID(),
      userId,
      ideaId,
      taskId: kind === 'task' ? id : null,
      projectId: kind === 'project' ? id : null,
      toIdeaId: kind === 'idea' ? id : null,
    })))
    .catch((error: unknown) => {
      throw violates(error, 'FOREIGN KEY') ? notFound('What the idea links to') : error;
    });
}

@Injectable()
export class Ideas {
  constructor(@Inject(Database) private readonly database: Database) {}

  async list(userId: string, { taskId, projectId, date }: NonNullable<InputOf<'listIdeas'>['query']>): Promise<{ ideas: Idea[]; more: boolean }> {
    const { db } = this.database;
    const linked = (about: Parameters<typeof and>[0]) =>
      exists(db.select({ id: ideaLinks.id }).from(ideaLinks).where(and(eq(ideaLinks.userId, ideas.userId), eq(ideaLinks.ideaId, ideas.id), about)));
    const tasksOf = (id: string) => db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.projectId, id)));
    const found = await readIdeas(
      db,
      userId,
      and(
        date ? eq(ideas.date, date) : undefined,
        taskId ? linked(eq(ideaLinks.taskId, taskId)) : undefined,
        projectId ? linked(or(eq(ideaLinks.projectId, projectId), inArray(ideaLinks.taskId, tasksOf(projectId)))) : undefined,
      ),
      MAX_LISTED_IDEAS + 1,
    );
    return { ideas: found.slice(0, MAX_LISTED_IDEAS), more: found.length > MAX_LISTED_IDEAS };
  }

  one(userId: string, id: string): Promise<Idea> {
    return oneIdea(this.database.db, userId, id);
  }

  create({ id: userId, timeZone }: User, { text, links }: InputOf<'createIdea'>['body']): Promise<Idea> {
    const id = randomUUID();
    const now = new Date();
    return this.database.write(async (tx) => {
      await tx.insert(ideas).values({ id, userId, text, date: todayIn(timeZone, now.getTime()), createdAt: now, updatedAt: now });
      await setLinks(tx, userId, id, links);
      return oneIdea(tx, userId, id);
    });
  }

  update(userId: string, id: string, { text, links }: InputOf<'updateIdea'>['body']): Promise<Idea> {
    return this.database.write(async (tx) => {
      const changed = await tx.update(ideas).set({ text, updatedAt: new Date() }).where(ownIdea(userId, id)).returning({ id: ideas.id });
      if (changed.length === 0) throw notFound('Idea');
      if (links) await setLinks(tx, userId, id, links);
      return oneIdea(tx, userId, id);
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.database.write((tx) => tx.delete(ideas).where(ownIdea(userId, id)).returning({ id: ideas.id }));
    if (deleted.length === 0) throw notFound('Idea');
  }
}
