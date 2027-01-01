import { z } from 'zod';
import { zAuthStatus, zChangePassword, zLogin, zRegister, zUpdateMe, zUser } from './account.js';
import { zDateParams, zDay, zToday, zWeek, zYear, zYearParams, zYearQuery } from './calendar.js';
import { zIdParams } from './common.js';
import { zBrain, zCreateIdea, zIdea, zIdeaQuery, zIdeas, zUpdateIdea } from './ideas.js';
import { zLabel, zSaveLabel } from './labels.js';
import { zMoney, zMoneyEntry, zSaveMoneyCategory, zSaveMoneyEntry } from './money.js';
import { zDevice, zDeviceEndpoint, zNoticeSettings, zSaveNoticeSettings } from './notices.js';
import { zFound, zSearchQuery } from './search.js';
import { zCreateGoal, zSaveDayPage, zSaveSheet, zUpdateGoal, zWeekGoal, zWeekSheet } from './sheet.js';
import {
  zAddLessons, zArea, zCopyTask, zCreateArea, zCreateEntry, zCreateProject, zCreateTask, zMoveTasks, zOrderTasks, zProject, zProjectQuery,
  zTask, zTaskDetail, zTaskQuery, zTimeEntry, zUpdateArea, zUpdateEntry, zUpdateProject, zUpdateTask,
} from './work.js';

export interface RouteDef {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Below `/api`, with `:param` placeholders. */
  path: string;
  summary: string;
  public?: true;
  status: 200 | 201 | 204;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response?: z.ZodType;
}

/** The whole HTTP API. The server, the web client, the tests and openapi.json all read this table. */
export const routes = {
  health: { method: 'GET', path: '/health', summary: 'Liveness and database check', public: true, status: 200, response: z.object({ ok: z.literal(true) }) },

  authStatus: { method: 'GET', path: '/auth/status', summary: 'Whether the first account can still be created', public: true, status: 200, response: zAuthStatus },
  register: { method: 'POST', path: '/auth/register', summary: 'Create the only account and sign in', public: true, status: 201, body: zRegister, response: zUser },
  login: { method: 'POST', path: '/auth/login', summary: 'Sign in', public: true, status: 200, body: zLogin, response: zUser },
  refresh: { method: 'POST', path: '/auth/refresh', summary: 'Trade the refresh cookie for a new access cookie', public: true, status: 200, response: zUser },
  logout: { method: 'POST', path: '/auth/logout', summary: 'End this session and clear cookies', public: true, status: 204 },

  me: { method: 'GET', path: '/me', summary: 'Signed-in user', status: 200, response: zUser },
  updateMe: { method: 'PATCH', path: '/me', summary: 'Change name, language, time zone or week start', status: 200, body: zUpdateMe, response: zUser },
  changePassword: { method: 'POST', path: '/me/password', summary: 'Change password and end other sessions', status: 204, body: zChangePassword },

  listAreas: { method: 'GET', path: '/areas', summary: 'Areas of life in display order', status: 200, response: z.array(zArea) },
  createArea: { method: 'POST', path: '/areas', summary: 'Add an area', status: 201, body: zCreateArea, response: zArea },
  updateArea: { method: 'PATCH', path: '/areas/:id', summary: 'Rename, recolor or reorder an area', status: 200, params: zIdParams, body: zUpdateArea, response: zArea },
  deleteArea: { method: 'DELETE', path: '/areas/:id', summary: 'Delete an area that has no projects', status: 204, params: zIdParams },

  listLabels: { method: 'GET', path: '/labels', summary: 'The labels the user made, by name', status: 200, response: z.array(zLabel) },
  createLabel: { method: 'POST', path: '/labels', summary: 'Make a label', status: 201, body: zSaveLabel, response: zLabel },
  updateLabel: { method: 'PATCH', path: '/labels/:id', summary: 'Change a label everywhere it is used', status: 200, params: zIdParams, body: zSaveLabel, response: zLabel },
  deleteLabel: { method: 'DELETE', path: '/labels/:id', summary: 'Delete a label and take it off everything', status: 204, params: zIdParams },

  listProjects: { method: 'GET', path: '/projects', summary: 'Projects and courses with progress', status: 200, query: zProjectQuery, response: z.array(zProject) },
  createProject: { method: 'POST', path: '/projects', summary: 'Add a project, or a course with numbered lessons', status: 201, body: zCreateProject, response: zProject },
  getProject: { method: 'GET', path: '/projects/:id', summary: 'One project with progress', status: 200, params: zIdParams, response: zProject },
  updateProject: { method: 'PATCH', path: '/projects/:id', summary: 'Edit a project or change its status', status: 200, params: zIdParams, body: zUpdateProject, response: zProject },
  deleteProject: { method: 'DELETE', path: '/projects/:id', summary: 'Delete a project with its tasks and sessions', status: 204, params: zIdParams },
  addLessons: { method: 'POST', path: '/projects/:id/lessons', summary: 'Append numbered lessons to a course', status: 201, params: zIdParams, body: zAddLessons, response: zProject },

  listTasks: { method: 'GET', path: '/tasks', summary: 'Tasks by project, state or schedule', status: 200, query: zTaskQuery, response: z.array(zTask) },
  createTask: { method: 'POST', path: '/tasks', summary: 'Add a task', status: 201, body: zCreateTask, response: zTask },
  moveTasks: { method: 'POST', path: '/tasks/move', summary: 'Move open tasks to a day, or off the calendar', status: 200, body: zMoveTasks, response: z.array(zTask) },
  orderTasks: { method: 'POST', path: '/tasks/order', summary: 'Put the open tasks of a day in order', status: 204, body: zOrderTasks },
  getTask: { method: 'GET', path: '/tasks/:id', summary: 'One task with sessions and postponements', status: 200, params: zIdParams, response: zTaskDetail },
  updateTask: { method: 'PATCH', path: '/tasks/:id', summary: 'Edit a task', status: 200, params: zIdParams, body: zUpdateTask, response: zTask },
  deleteTask: { method: 'DELETE', path: '/tasks/:id', summary: 'Delete a task with its sessions', status: 204, params: zIdParams },
  startTask: { method: 'POST', path: '/tasks/:id/start', summary: 'Start the timer; stops any other running task and reopens a finished one', status: 200, params: zIdParams, response: zTask },
  stopTask: { method: 'POST', path: '/tasks/:id/stop', summary: 'Pause the timer', status: 200, params: zIdParams, response: zTask },
  completeTask: { method: 'POST', path: '/tasks/:id/complete', summary: 'Finish the task and stop its timer', status: 200, params: zIdParams, response: zTask },
  reopenTask: { method: 'POST', path: '/tasks/:id/reopen', summary: 'Mark a finished task as not finished', status: 200, params: zIdParams, response: zTask },

  copyTask: { method: 'POST', path: '/tasks/:id/copy', summary: 'Put a copy of a task on a day; the task itself stays as it is', status: 201, params: zIdParams, body: zCopyTask, response: zTask },
  skipTask: { method: 'POST', path: '/tasks/:id/skip', summary: 'Move a repeating task to its next day', status: 200, params: zIdParams, response: zTask },

  createEntry: { method: 'POST', path: '/tasks/:id/entries', summary: 'Add a past session by hand', status: 201, params: zIdParams, body: zCreateEntry, response: zTimeEntry },
  updateEntry: { method: 'PATCH', path: '/entries/:id', summary: 'Correct a session', status: 200, params: zIdParams, body: zUpdateEntry, response: zTimeEntry },
  deleteEntry: { method: 'DELETE', path: '/entries/:id', summary: 'Delete a session', status: 204, params: zIdParams },

  search: { method: 'GET', path: '/search', summary: 'Tasks, projects, courses and ideas that have all the words', status: 200, query: zSearchQuery, response: zFound },

  listIdeas: { method: 'GET', path: '/ideas', summary: 'Ideas with their links, the newest first', status: 200, query: zIdeaQuery, response: zIdeas },
  createIdea: { method: 'POST', path: '/ideas', summary: 'Write down an idea today', status: 201, body: zCreateIdea, response: zIdea },
  getIdea: { method: 'GET', path: '/ideas/:id', summary: 'One idea with its links both ways', status: 200, params: zIdParams, response: zIdea },
  updateIdea: { method: 'PATCH', path: '/ideas/:id', summary: 'Change the text or the links of an idea', status: 200, params: zIdParams, body: zUpdateIdea, response: zIdea },
  deleteIdea: { method: 'DELETE', path: '/ideas/:id', summary: 'Delete an idea; what it was linked to stays', status: 204, params: zIdParams },
  brain: { method: 'GET', path: '/brain', summary: 'Everything as dots, and the links between them', status: 200, response: zBrain },

  today: { method: 'GET', path: '/today', summary: 'Everything the home screen shows', status: 200, response: zToday },
  day: { method: 'GET', path: '/days/:date', summary: 'What happened on one day, grouped by project', status: 200, params: zDateParams, response: zDay },
  week: { method: 'GET', path: '/weeks/:date', summary: 'The week that contains a date', status: 200, params: zDateParams, response: zWeek },
  year: { method: 'GET', path: '/years/:year', summary: 'Every day of a year for the dot grid', status: 200, params: zYearParams, query: zYearQuery, response: zYear },

  weekSheet: { method: 'GET', path: '/weeks/:date/sheet', summary: 'What is written on the paper of a week: goals, water, notes, scores and the review', status: 200, params: zDateParams, response: zWeekSheet },
  saveWeekSheet: { method: 'PATCH', path: '/weeks/:date/sheet', summary: 'Write the review of a week', status: 204, params: zDateParams, body: zSaveSheet },
  saveDayPage: { method: 'PATCH', path: '/days/:date/page', summary: 'Write the water and the note of a day', status: 204, params: zDateParams, body: zSaveDayPage },
  createWeekGoal: { method: 'POST', path: '/weeks/:date/goals', summary: 'Add a goal to a week', status: 201, params: zDateParams, body: zCreateGoal, response: zWeekGoal },
  repeatWeekGoals: { method: 'POST', path: '/weeks/:date/goals/repeat', summary: 'Take over the goals of the week before', status: 204, params: zDateParams },
  updateWeekGoal: { method: 'PATCH', path: '/goals/:id', summary: 'Mark steps of a goal, or change it', status: 200, params: zIdParams, body: zUpdateGoal, response: zWeekGoal },
  deleteWeekGoal: { method: 'DELETE', path: '/goals/:id', summary: 'Delete a goal', status: 204, params: zIdParams },

  noticeSettings: { method: 'GET', path: '/notices/settings', summary: 'What to notify about', status: 200, response: zNoticeSettings },
  saveNoticeSettings: { method: 'PATCH', path: '/notices/settings', summary: 'Choose what to notify about, and when the morning is', status: 200, body: zSaveNoticeSettings, response: zNoticeSettings },
  saveDevice: { method: 'POST', path: '/notices/devices', summary: 'Send notices to this browser for as long as it is signed in', status: 204, body: zDevice },
  removeDevice: { method: 'POST', path: '/notices/devices/remove', summary: 'Stop sending notices to a browser', status: 204, body: zDeviceEndpoint },
  testNotice: { method: 'POST', path: '/notices/test', summary: 'Send a notice to one browser now', status: 204, body: zDeviceEndpoint },
  runNotices: { method: 'POST', path: '/notices/run', summary: 'Send what is due. Called by the scheduler, with `Authorization: Bearer <CRON_SECRET>`', public: true, status: 200, response: z.object({ sent: z.number().int() }) },

  money: { method: 'GET', path: '/money/months/:date', summary: 'The money month, from payday to payday, that contains a date', status: 200, params: zDateParams, response: zMoney },
  createMoneyEntry: { method: 'POST', path: '/money/entries', summary: 'Write down salary, income, spending, saving or investing', status: 201, body: zSaveMoneyEntry, response: zMoneyEntry },
  updateMoneyEntry: { method: 'PATCH', path: '/money/entries/:id', summary: 'Correct a movement of money', status: 200, params: zIdParams, body: zSaveMoneyEntry, response: zMoneyEntry },
  deleteMoneyEntry: { method: 'DELETE', path: '/money/entries/:id', summary: 'Delete a movement of money', status: 204, params: zIdParams },
  createMoneyCategory: { method: 'POST', path: '/money/categories', summary: 'Add a spending category', status: 204, body: zSaveMoneyCategory },
  updateMoneyCategory: { method: 'PATCH', path: '/money/categories/:id', summary: 'Rename a category or change its monthly limit', status: 204, params: zIdParams, body: zSaveMoneyCategory },
  deleteMoneyCategory: { method: 'DELETE', path: '/money/categories/:id', summary: 'Delete a category; its spending stays without one', status: 204, params: zIdParams },
} as const satisfies Record<string, RouteDef>;

export type Routes = typeof routes;
export type RouteName = keyof Routes;

type In<R, K extends string> = R extends Record<K, infer S extends z.ZodType> ? { [P in K]: z.input<S> } : unknown;

/** What a caller passes: `{ params, query, body }`, only the parts the route has. */
export type RequestOf<K extends RouteName> = In<Routes[K], 'params'> &
  (Routes[K] extends { query: infer Q extends z.ZodType } ? { query?: z.input<Q> } : unknown) &
  In<Routes[K], 'body'>;

export type ResponseOf<K extends RouteName> = Routes[K] extends { response: infer S extends z.ZodType } ? z.output<S> : void;
