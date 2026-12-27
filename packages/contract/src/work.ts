import { z } from 'zod';
import { zAreaColor, zId, zInstant, zLocalDate, zNote, zTime, zTitle, zUrl } from './common.js';
import { zLabel, zLabelIds } from './labels.js';

/* ---------- Areas of life ---------- */

export const zArea = z.object({
  id: zId,
  name: z.string(),
  color: zAreaColor,
  sortOrder: z.number().int(),
  /** Includes the inbox. An area can only be deleted at 0. */
  projectCount: z.number().int(),
});
export type Area = z.infer<typeof zArea>;

export const zCreateArea = z.object({ name: z.string().trim().min(1).max(60), color: zAreaColor });
export const zUpdateArea = zCreateArea.extend({ sortOrder: z.number().int().min(0).max(1000) }).partial();

/* ---------- Projects and courses ---------- */

export const zProjectKind = z.enum(['project', 'course']);
export const zProjectStatus = z.enum(['active', 'paused', 'done']);
export type ProjectKind = z.infer<typeof zProjectKind>;
export type ProjectStatus = z.infer<typeof zProjectStatus>;

/** The little that a task or a day needs to show and link to its project. */
export const zProjectRef = z.object({
  id: zId,
  name: z.string(),
  kind: zProjectKind,
  isInbox: z.boolean(),
  color: zAreaColor,
});
export type ProjectRef = z.infer<typeof zProjectRef>;

export const zProject = zProjectRef.extend({
  area: z.object({ id: zId, name: z.string(), color: zAreaColor }),
  status: zProjectStatus,
  note: z.string().nullable(),
  url: z.string().nullable(),
  startDate: zLocalDate.nullable(),
  dueDate: zLocalDate.nullable(),
  completedAt: zInstant.nullable(),
  createdAt: zInstant,
  /** By name. */
  labels: z.array(zLabel),
  /** For a course these are its lessons. */
  totalTasks: z.number().int(),
  doneTasks: z.number().int(),
  /** Closed sessions only. */
  trackedSeconds: z.number().int(),
  /** Last local day with a session or a finished task. */
  lastActivityDate: zLocalDate.nullable(),
});
export type Project = z.infer<typeof zProject>;

const projectFields = {
  name: zTitle,
  areaId: zId,
  note: zNote.nullable(),
  url: zUrl.nullable(),
  startDate: zLocalDate.nullable(),
  dueDate: zLocalDate.nullable(),
};

export const zLessonCount = z.number().int().min(1).max(300);
/** A course can hold this many tasks, so its page can always list them all. */
export const MAX_COURSE_TASKS = 1000;

export const zCreateProject = z
  .object({ ...projectFields, kind: zProjectKind, lessonCount: zLessonCount })
  /** `areaId` defaults to the first area. `lessonCount` creates numbered lessons. */
  .partial({ areaId: true, note: true, url: true, startDate: true, dueDate: true, lessonCount: true })
  .refine((p) => p.kind === 'course' || p.lessonCount === undefined, {
    path: ['lessonCount'],
    message: 'Only a course has lessons',
  })
  .refine((p) => !p.startDate || !p.dueDate || p.startDate <= p.dueDate, {
    path: ['dueDate'],
    message: 'Due date is before the start date',
  });

export const zUpdateProject = z.object({ ...projectFields, status: zProjectStatus, labelIds: zLabelIds }).partial();
export const zAddLessons = z.object({ count: zLessonCount });
export const zProjectQuery = z.object({ kind: zProjectKind.optional(), status: zProjectStatus.optional() });

/* ---------- Tasks ---------- */

/**
 * Derived, never stored:
 * done = has completedAt; running = has an open session; started = has closed sessions; todo = none of these.
 */
export const zTaskStatus = z.enum(['todo', 'started', 'running', 'done']);
export type TaskStatus = z.infer<typeof zTaskStatus>;

export const zPriority = z.enum(['high', 'normal', 'low']);
export type Priority = z.infer<typeof zPriority>;

/** On chosen weekdays (0 = Sunday), all seven for every day, or once a month. */
export const zRepeat = z.discriminatedUnion('every', [
  z.object({
    every: z.literal('week'),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).refine((days) => new Set(days).size === days.length, 'A day is named twice'),
  }),
  z.object({ every: z.literal('month'), day: z.number().int().min(1).max(31) }),
]);

export const zTask = z.object({
  id: zId,
  title: z.string(),
  url: z.string().nullable(),
  hasNote: z.boolean(),
  project: zProjectRef,
  plannedDate: zLocalDate.nullable(),
  /** What has one is an appointment. It stays when the day changes. */
  plannedTime: z.string().nullable(),
  plannedMinutes: z.number().int().nullable(),
  position: z.number().int(),
  priority: zPriority,
  /** By name. */
  labels: z.array(zLabel),
  /** Finishing the task creates it again for its next day, and the rule goes with the new one. */
  repeat: zRepeat.nullable(),
  status: zTaskStatus,
  completedAt: zInstant.nullable(),
  /** Closed sessions only. While running, add `now - runningSince`. */
  trackedSeconds: z.number().int(),
  runningSince: zInstant.nullable(),
  postponedCount: z.number().int(),
});
export type Task = z.infer<typeof zTask>;

export const zTimeEntry = z.object({
  id: zId,
  taskId: zId,
  startedAt: zInstant,
  /** Null while the session is running. */
  endedAt: zInstant.nullable(),
});
export type TimeEntry = z.infer<typeof zTimeEntry>;

export const zTaskDetail = zTask.extend({
  note: z.string().nullable(),
  createdAt: zInstant,
  /** Newest first. */
  entries: z.array(zTimeEntry),
  /** Newest first. `toDate` is null when the task was taken off the calendar. */
  postponements: z.array(z.object({ fromDate: zLocalDate, toDate: zLocalDate.nullable(), createdAt: zInstant })),
});
export type TaskDetail = z.infer<typeof zTaskDetail>;

const taskFields = {
  title: zTitle,
  projectId: zId,
  note: zNote.nullable(),
  url: zUrl.nullable(),
  plannedDate: zLocalDate.nullable(),
  plannedTime: zTime.nullable(),
  plannedMinutes: z.number().int().min(1).max(1440).nullable(),
  priority: zPriority,
};

/** `projectId` defaults to the inbox project. */
export const zCreateTask = z
  .object(taskFields)
  .partial({ projectId: true, note: true, url: true, plannedDate: true, plannedTime: true, plannedMinutes: true, priority: true });
export const zUpdateTask = z
  .object({
    ...taskFields,
    labelIds: zLabelIds,
    /** Corrects when a finished task was finished. Not in the future, and only on a finished task. */
    completedAt: zInstant,
    /**
     * Only on an open task outside courses. The task moves to the first day of the rule, unless it is on one already.
     * Null: it no longer repeats.
     */
    repeat: zRepeat.nullable(),
  })
  .partial();

/**
 * Open and all tasks come by project age, then position; `state=done` comes newest finished first.
 * Without `projectId`, `scheduled=false` leaves out tasks of paused and finished projects.
 */
export const zTaskQuery = z.object({
  projectId: zId.optional(),
  /** Tasks that have this label themselves. */
  labelId: zId.optional(),
  state: z.enum(['open', 'done', 'all']).default('all'),
  /** `'false'` lists tasks without a planned date. */
  scheduled: z.stringbool().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(1000),
});

export const zMoveTasks = z.object({
  taskIds: z.array(zId).min(1).max(200),
  /** Null takes them off the calendar. */
  toDate: zLocalDate.nullable(),
  /** Takes back a move made by mistake: going back is not a postponement, so none is written. */
  undo: z.boolean().optional(),
});

/** The copy is a new open task on that day. */
export const zCopyTask = z.object({ toDate: zLocalDate });

/** The order for one day, first to last: open tasks that are all planned for the same day. */
export const zOrderTasks = z.object({ taskIds: z.array(zId).min(1).max(200) });

/* ---------- Sessions ---------- */

export const zCreateEntry = z
  .object({ startedAt: zInstant, endedAt: zInstant })
  .refine((e) => Date.parse(e.startedAt) < Date.parse(e.endedAt), { path: ['endedAt'], message: 'End is before start' });
/** Editing a running session with `endedAt` closes it at that time ("I forgot to stop"). */
export const zUpdateEntry = z.object({ startedAt: zInstant, endedAt: zInstant }).partial();
