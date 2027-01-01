import { z } from 'zod';
import { zAreaColor, zId, zInstant, zLocalDate } from './common.js';

/** More ideas than this are not listed: searching finds an old one sooner than scrolling. */
export const MAX_LISTED_IDEAS = 200;
export const MAX_LINKS_OF_IDEA = 30;
/** More tasks than this are not drawn on the map. */
export const MAX_BRAIN_TASKS = 500;

const zIdeaText = z.string().trim().min(1).max(5000);

/** What an idea can be about. Its day is not a link: that is the day it was written. */
export const zIdeaTarget = z.object({ kind: z.enum(['idea', 'task', 'project']), id: zId });
export type IdeaTarget = z.infer<typeof zIdeaTarget>;

/** `name` is what the target is called now, also after it was renamed. */
export const zIdeaLink = zIdeaTarget.extend({ name: z.string() });
export type IdeaLink = z.infer<typeof zIdeaLink>;

export const zIdea = z.object({
  id: zId,
  text: z.string(),
  /** The day it was written. */
  date: zLocalDate,
  links: z.array(zIdeaLink),
  /** Other ideas that link to this one. */
  linkedFrom: z.array(zIdeaLink),
  createdAt: zInstant,
});
export type Idea = z.infer<typeof zIdea>;

/** `projectId` also finds ideas about the tasks of the project. */
export const zIdeaQuery = z.object({ taskId: zId, projectId: zId, date: zLocalDate }).partial();
/** The newest first. */
export const zIdeas = z.object({ ideas: z.array(zIdea), more: z.boolean() });

/** All the links that an idea should have from now on. */
const zLinks = z.array(zIdeaTarget).max(MAX_LINKS_OF_IDEA);
export const zCreateIdea = z.object({ text: zIdeaText, links: zLinks.default([]) });
export const zUpdateIdea = z.object({ text: zIdeaText, links: zLinks }).partial();

const NAME_LENGTH = 80;
/** An idea has no title. It is called by its first line. */
export function ideaName(text: string): string {
  const line = text.trim().split('\n', 1)[0]!.trim();
  const letters = [...line];
  return letters.length > NAME_LENGTH ? `${letters.slice(0, NAME_LENGTH - 1).join('').trimEnd()}…` : line;
}

/**
 * One dot of the map. `id` is the id of what it stands for; a `day` and a `week` have their (first) date as `id` and
 * as `name`. Only days and weeks that something was written about are dots.
 */
export const zBrainDot = z.object({
  kind: z.enum(['idea', 'task', 'project', 'course', 'label', 'day', 'week']),
  id: z.string(),
  name: z.string(),
  /** Of a project, a course or a label. */
  color: zAreaColor.nullable(),
  /** A finished task, project or course. */
  done: z.boolean(),
});
export type BrainDot = z.infer<typeof zBrainDot>;

export const zBrain = z.object({
  dots: z.array(zBrainDot),
  /** Two places in `dots` that belong together. */
  links: z.array(z.tuple([z.number().int(), z.number().int()])),
  /** There are more tasks than `MAX_BRAIN_TASKS`. */
  more: z.boolean(),
});
export type Brain = z.infer<typeof zBrain>;
