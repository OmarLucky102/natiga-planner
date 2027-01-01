import { type Idea, ideaName, type IdeaLink } from '@life/contract';
import { and, desc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import type { Reader } from '../core/database.js';
import { ideaLinks, ideas, projects, tasks } from '../db/schema.js';

/** Ideas with their links both ways, the newest first. */
export async function readIdeas(reader: Reader, userId: string, where: SQL | undefined, limit: number): Promise<Idea[]> {
  const rows = await reader
    .select({ id: ideas.id, text: ideas.text, date: ideas.date, createdAt: ideas.createdAt })
    .from(ideas)
    .where(and(eq(ideas.userId, userId), where))
    .orderBy(desc(ideas.createdAt), desc(ideas.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);

  const [links, backlinks] = await Promise.all([
    reader
      .select({
        ideaId: ideaLinks.ideaId,
        taskId: ideaLinks.taskId,
        projectId: ideaLinks.projectId,
        toIdeaId: ideaLinks.toIdeaId,
        name: sql<string>`coalesce(${tasks.title}, ${projects.name}, ${ideas.text}, '')`,
      })
      .from(ideaLinks)
      .leftJoin(tasks, and(eq(tasks.userId, ideaLinks.userId), eq(tasks.id, ideaLinks.taskId)))
      .leftJoin(projects, and(eq(projects.userId, ideaLinks.userId), eq(projects.id, ideaLinks.projectId)))
      .leftJoin(ideas, and(eq(ideas.userId, ideaLinks.userId), eq(ideas.id, ideaLinks.toIdeaId)))
      .where(and(eq(ideaLinks.userId, userId), inArray(ideaLinks.ideaId, ids)))
      // As they were added.
      .orderBy(sql`${ideaLinks}.rowid`),
    reader
      .select({ toIdeaId: ideaLinks.toIdeaId, id: ideas.id, text: ideas.text })
      .from(ideaLinks)
      .innerJoin(ideas, and(eq(ideas.userId, ideaLinks.userId), eq(ideas.id, ideaLinks.ideaId)))
      .where(and(eq(ideaLinks.userId, userId), inArray(ideaLinks.toIdeaId, ids)))
      .orderBy(desc(ideas.createdAt), desc(ideas.id)),
  ]);

  return rows.map(({ id, text, date, createdAt }) => ({
    id,
    text,
    date,
    createdAt: createdAt.toISOString(),
    links: links.filter((link) => link.ideaId === id).flatMap(toLink),
    linkedFrom: backlinks.filter((link) => link.toIdeaId === id).map((from) => ({ kind: 'idea' as const, id: from.id, name: ideaName(from.text) })),
  }));
}

function toLink({ taskId, projectId, toIdeaId, name }: { taskId: string | null; projectId: string | null; toIdeaId: string | null; name: string }): IdeaLink[] {
  if (taskId) return [{ kind: 'task', id: taskId, name }];
  if (projectId) return [{ kind: 'project', id: projectId, name }];
  return toIdeaId ? [{ kind: 'idea', id: toIdeaId, name: ideaName(name) }] : [];
}
