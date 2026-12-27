import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';

/*
 * Ownership rule: every table carries `user_id`, and every relation between owned rows is a composite
 * foreign key `(user_id, x_id) -> x(user_id, id)`. The database itself therefore refuses to link one
 * user's row to another user's row, and `user_id` can never disagree with the parent.
 *
 * Nothing that can be computed is stored: task status, time totals, lesson counts, streaks and missed
 * days all come from `tasks`, `time_entries` and `task_postponements`.
 *
 * Instants are UTC epoch milliseconds. Calendar days are `YYYY-MM-DD` text in the user's time zone.
 */

const id = () => text('id').primaryKey();
const instant = (name: string) => integer(name, { mode: 'timestamp_ms' });
const createdAt = () => instant('created_at').notNull();
const updatedAt = () => instant('updated_at').notNull();
const isDate = (column: string) => sql.raw(`${column} is null or ${column} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`);

export const users = sqliteTable(
  'users',
  {
    id: id(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    locale: text('locale', { enum: ['ar', 'en'] }).notNull(),
    timeZone: text('time_zone').notNull(),
    weekStart: integer('week_start').notNull().default(6),
    dayMinutes: integer('day_minutes').default(300),
    payDay: integer('pay_day').notNull().default(26),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  () => [
    check('users_locale', sql.raw(`locale in ('ar', 'en')`)),
    check('users_week_start', sql.raw('week_start between 0 and 6')),
    check('users_day_minutes', sql.raw('day_minutes is null or day_minutes between 1 and 1440')),
    check('users_pay_day', sql.raw('pay_day between 1 and 31')),
  ],
);

/** One signed-in device. Holds only hashes of the refresh secret. */
export const authSessions = sqliteTable(
  'auth_sessions',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** The secret before the last rotation: accepted briefly for a second tab or a lost answer, theft after that. */
    previousTokenHash: text('previous_token_hash'),
    rotatedAt: instant('rotated_at').notNull(),
    expiresAt: instant('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('auth_sessions_user').on(t.userId)],
);

/** Sign-in attempts per client in fixed windows; lives in the database because server memory is not shared. */
export const authAttempts = sqliteTable(
  'auth_attempts',
  {
    key: text('key').notNull(),
    windowStart: instant('window_start').notNull(),
    count: integer('count').notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

export const areas = sqliteTable(
  'areas',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color', { enum: ['blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink'] }).notNull(),
    sortOrder: integer('sort_order').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('areas_owner').on(t.userId, t.id),
    unique('areas_name').on(t.userId, t.name),
    check('areas_color', sql.raw(`color in ('blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink')`)),
  ],
);

export const projects = sqliteTable(
  'projects',
  {
    id: id(),
    userId: text('user_id').notNull(),
    areaId: text('area_id').notNull(),
    kind: text('kind', { enum: ['project', 'course'] }).notNull(),
    name: text('name').notNull(),
    note: text('note'),
    url: text('url'),
    status: text('status', { enum: ['active', 'paused', 'done'] }).notNull().default('active'),
    /** The one project that catches tasks added without choosing a project. */
    isInbox: integer('is_inbox', { mode: 'boolean' }).notNull().default(false),
    startDate: text('start_date'),
    dueDate: text('due_date'),
    completedAt: instant('completed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('projects_owner').on(t.userId, t.id),
    foreignKey({ name: 'projects_area', columns: [t.userId, t.areaId], foreignColumns: [areas.userId, areas.id] }).onDelete('restrict'),
    index('projects_by_area').on(t.userId, t.areaId),
    uniqueIndex('projects_one_inbox').on(t.userId).where(sql.raw('is_inbox = 1')),
    check('projects_kind', sql.raw(`kind in ('project', 'course')`)),
    check('projects_status', sql.raw(`status in ('active', 'paused', 'done')`)),
    check('projects_done_has_date', sql.raw(`(status = 'done') = (completed_at is not null)`)),
    check('projects_inbox_active', sql.raw(`is_inbox = 0 or (kind = 'project' and status = 'active')`)),
    check('projects_start_date', isDate('start_date')),
    check('projects_due_date', isDate('due_date')),
    check('projects_date_order', sql.raw('start_date is null or due_date is null or start_date <= due_date')),
  ],
);

/** A course lesson is simply a task of a project whose kind is `course`. */
export const tasks = sqliteTable(
  'tasks',
  {
    id: id(),
    userId: text('user_id').notNull(),
    projectId: text('project_id').notNull(),
    title: text('title').notNull(),
    note: text('note'),
    url: text('url'),
    plannedDate: text('planned_date'),
    /** `09:30`. A task with a time is an appointment. */
    plannedTime: text('planned_time'),
    plannedMinutes: integer('planned_minutes'),
    position: integer('position').notNull(),
    priority: text('priority', { enum: ['high', 'normal', 'low'] }).notNull().default('normal'),
    /** Its place among the tasks of its day once someone put them in order. Lost with a new day or priority. */
    dayOrder: integer('day_order'),
    completedAt: instant('completed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('tasks_owner').on(t.userId, t.id),
    foreignKey({ name: 'tasks_project', columns: [t.userId, t.projectId], foreignColumns: [projects.userId, projects.id] }).onDelete('cascade'),
    index('tasks_by_project').on(t.userId, t.projectId, t.position),
    index('tasks_by_planned_date').on(t.userId, t.plannedDate),
    index('tasks_by_completed_at').on(t.userId, t.completedAt),
    check('tasks_planned_date', isDate('planned_date')),
    check('tasks_priority', sql.raw(`priority in ('high', 'normal', 'low')`)),
    check('tasks_planned_time', sql.raw(`planned_time is null or planned_time glob '[0-2][0-9]:[0-5][0-9]'`)),
    check('tasks_planned_minutes', sql.raw('planned_minutes is null or planned_minutes between 1 and 1440')),
  ],
);

/**
 * The rule of a repeating task. It belongs to the one occurrence that is still to be done: finishing that creates the
 * next one and hands the rule on. Exactly one of `weekdays` and `month_day` is set.
 */
export const taskRepeats = sqliteTable(
  'task_repeats',
  {
    taskId: text('task_id').primaryKey(),
    userId: text('user_id').notNull(),
    /** One bit a day, 1 for Sunday to 64 for Saturday. */
    weekdays: integer('weekdays'),
    monthDay: integer('month_day'),
    /** The day of the rule that this occurrence stands for, also when it was moved to do it earlier or later. */
    date: text('date').notNull(),
    /**
     * The occurrence whose finishing created this one, so that reopening it can take this one back. The only relation
     * without `user_id`: SQLite would clear that column too when the old occurrence is deleted.
     */
    previousTaskId: text('previous_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  },
  (t) => [
    foreignKey({ name: 'task_repeats_task', columns: [t.userId, t.taskId], foreignColumns: [tasks.userId, tasks.id] }).onDelete('cascade'),
    index('task_repeats_by_task').on(t.userId, t.taskId),
    index('task_repeats_by_previous').on(t.previousTaskId),
    check('task_repeats_one_rule', sql.raw('(weekdays is null) <> (month_day is null)')),
    check('task_repeats_weekdays', sql.raw('weekdays is null or weekdays between 1 and 127')),
    check('task_repeats_month_day', sql.raw('month_day is null or month_day between 1 and 31')),
    check('task_repeats_date', isDate('date')),
  ],
);

/** One sitting of work. The open one (no `ended_at`) is the running timer. */
export const timeEntries = sqliteTable(
  'time_entries',
  {
    id: id(),
    userId: text('user_id').notNull(),
    taskId: text('task_id').notNull(),
    startedAt: instant('started_at').notNull(),
    endedAt: instant('ended_at'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: 'time_entries_task', columns: [t.userId, t.taskId], foreignColumns: [tasks.userId, tasks.id] }).onDelete('cascade'),
    index('time_entries_by_task').on(t.userId, t.taskId),
    index('time_entries_by_start').on(t.userId, t.startedAt),
    uniqueIndex('time_entries_one_running').on(t.userId).where(sql.raw('ended_at is null')),
    check('time_entries_order', sql.raw('ended_at is null or ended_at >= started_at')),
  ],
);

/** Written when a task is moved off a day that had already arrived. This history is what finds stuck tasks and missed days. */
export const taskPostponements = sqliteTable(
  'task_postponements',
  {
    id: id(),
    userId: text('user_id').notNull(),
    taskId: text('task_id').notNull(),
    fromDate: text('from_date').notNull(),
    /** Null: taken off the calendar. */
    toDate: text('to_date'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: 'task_postponements_task', columns: [t.userId, t.taskId], foreignColumns: [tasks.userId, tasks.id] }).onDelete('cascade'),
    unique('task_postponements_once').on(t.userId, t.taskId, t.fromDate),
    index('task_postponements_by_from_date').on(t.userId, t.fromDate),
    check('task_postponements_from_date', isDate('from_date')),
    check('task_postponements_to_date', isDate('to_date')),
    check('task_postponements_forward', sql.raw('to_date is null or to_date > from_date')),
  ],
);

export const moneyCategories = sqliteTable(
  'money_categories',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Hundredths, like every amount. */
    monthlyLimit: integer('monthly_limit'),
    sortOrder: integer('sort_order').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('money_categories_owner').on(t.userId, t.id),
    unique('money_categories_name').on(t.userId, t.name),
    check('money_categories_limit', sql.raw('monthly_limit is null or monthly_limit > 0')),
  ],
);

/** One movement of money, in hundredths. What is left, saved or carried over is always summed from these. */
export const moneyEntries = sqliteTable(
  'money_entries',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['salary', 'income', 'expense', 'saving', 'investment'] }).notNull(),
    amount: integer('amount').notNull(),
    date: text('date').notNull(),
    note: text('note'),
    categoryId: text('category_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({ name: 'money_entries_category', columns: [t.userId, t.categoryId], foreignColumns: [moneyCategories.userId, moneyCategories.id] }),
    index('money_entries_by_date').on(t.userId, t.date),
    index('money_entries_by_category').on(t.userId, t.categoryId),
    check('money_entries_kind', sql.raw(`kind in ('salary', 'income', 'expense', 'saving', 'investment')`)),
    check('money_entries_amount', sql.raw(`amount > 0 or (amount < 0 and kind in ('saving', 'investment'))`)),
    check('money_entries_category_of_expense', sql.raw(`category_id is null or kind = 'expense'`)),
    check('money_entries_date', isDate('date')),
  ],
);

/** Labels the user made. What something is by itself (task, project, course) is its kind, not a row here. */
export const labels = sqliteTable(
  'labels',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color', { enum: ['blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink'] }).notNull(),
    icon: text('icon', { enum: ['tag', 'star', 'heart', 'bolt', 'idea', 'wait', 'phone', 'cart', 'book', 'home'] }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('labels_owner').on(t.userId, t.id),
    unique('labels_name').on(t.userId, t.name),
    check('labels_color', sql.raw(`color in ('blue', 'violet', 'amber', 'teal', 'slate', 'brown', 'pink')`)),
  ],
);

export const taskLabels = sqliteTable(
  'task_labels',
  { userId: text('user_id').notNull(), taskId: text('task_id').notNull(), labelId: text('label_id').notNull() },
  (t) => [
    primaryKey({ columns: [t.userId, t.taskId, t.labelId] }),
    foreignKey({ name: 'task_labels_task', columns: [t.userId, t.taskId], foreignColumns: [tasks.userId, tasks.id] }).onDelete('cascade'),
    foreignKey({ name: 'task_labels_label', columns: [t.userId, t.labelId], foreignColumns: [labels.userId, labels.id] }).onDelete('cascade'),
    index('task_labels_by_label').on(t.userId, t.labelId),
  ],
);

export const projectLabels = sqliteTable(
  'project_labels',
  { userId: text('user_id').notNull(), projectId: text('project_id').notNull(), labelId: text('label_id').notNull() },
  (t) => [
    primaryKey({ columns: [t.userId, t.projectId, t.labelId] }),
    foreignKey({ name: 'project_labels_project', columns: [t.userId, t.projectId], foreignColumns: [projects.userId, projects.id] }).onDelete('cascade'),
    foreignKey({ name: 'project_labels_label', columns: [t.userId, t.labelId], foreignColumns: [labels.userId, labels.id] }).onDelete('cascade'),
    index('project_labels_by_label').on(t.userId, t.labelId),
  ],
);

/** What the person wrote about a week: thanks, and the review at its end. `week_start` is the day it began on. */
export const weekSheets = sqliteTable(
  'week_sheets',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    weekStart: text('week_start').notNull(),
    gratitude: text('gratitude'),
    good: text('good'),
    bad: text('bad'),
    lessons: text('lessons'),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.weekStart] }), check('week_sheets_week_start', isDate('week_start'))],
);

/** Goals of one week. The next week starts without any, or takes them over with nothing done. */
export const weekGoals = sqliteTable(
  'week_goals',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    weekStart: text('week_start').notNull(),
    kind: text('kind', { enum: ['exercise', 'care', 'challenge'] }).notNull(),
    title: text('title').notNull(),
    target: integer('target').notNull(),
    done: integer('done').notNull().default(0),
    /** The target is a limit instead of something to reach. Only then `done` can be one more: the limit was passed. */
    atMost: integer('at_most', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('week_goals_by_week').on(t.userId, t.weekStart),
    check('week_goals_kind', sql.raw(`kind in ('exercise', 'care', 'challenge')`)),
    check('week_goals_done', sql.raw('target between 1 and 12 and done between 0 and target + at_most')),
    check('week_goals_week_start', isDate('week_start')),
  ],
);

/** What the person wrote about a day. */
export const dayPages = sqliteTable(
  'day_pages',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    /** Glasses. */
    water: integer('water').notNull().default(0),
    note: text('note'),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.date] }),
    check('day_pages_water', sql.raw('water between 0 and 8')),
    check('day_pages_date', isDate('date')),
  ],
);
