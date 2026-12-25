import { z } from 'zod';
import { zAreaColor, zId } from './common.js';

export const zLabelIcon = z.enum(['tag', 'star', 'heart', 'bolt', 'idea', 'wait', 'phone', 'cart', 'book', 'home']);
export type LabelIcon = z.infer<typeof zLabelIcon>;

/** A label the user made. That something is a task, a project or a course is never one: it is told by its kind. */
export const zLabel = z.object({ id: zId, name: z.string(), color: zAreaColor, icon: zLabelIcon });
export type Label = z.infer<typeof zLabel>;

export const zSaveLabel = z.object({ name: z.string().trim().min(1).max(30), color: zAreaColor, icon: zLabelIcon });
/** All the labels that something should have from now on. */
export const zLabelIds = z.array(zId).max(20);
