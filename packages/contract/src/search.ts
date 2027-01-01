import { z } from 'zod';
import { zIdea } from './ideas.js';
import { zProject, zTask } from './work.js';

/** More than this many tasks are not listed: one more word finds the right one sooner than scrolling. */
export const MAX_FOUND_TASKS = 200;

export const MAX_FOUND_IDEAS = 50;

export const zSearchQuery = z.object({ q: z.string().trim().min(1).max(100) });

/** The part of the note where a word was found that is not in the title. Null when the title has them all. */
const zExcerpt = z.string().nullable();

export const zFound = z.object({
  /** Active ones first, then paused, then finished. */
  projects: z.array(z.object({ project: zProject, excerpt: zExcerpt })),
  /** Open ones first; among those, and among the finished, the ones found by their title, then the newest. */
  tasks: z.array(z.object({ task: zTask, excerpt: zExcerpt })),
  /** The newest first, at most `MAX_FOUND_IDEAS`. */
  ideas: z.array(zIdea),
  /** There are more tasks than `MAX_FOUND_TASKS`. */
  more: z.boolean(),
});
export type Found = z.infer<typeof zFound>;
