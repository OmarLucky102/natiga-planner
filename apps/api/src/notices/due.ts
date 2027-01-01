import { daysBetween, type LocalDate, localDate, localTime, type NoticeChoices, payMonth, zonedInstant } from '@life/contract';

const MINUTE = 60_000;
/**
 * The scheduler comes every quarter of an hour and may itself be up to a quarter late, so half an hour can pass between
 * two visits. Looking this far ahead still tells about an appointment ten minutes before it at the latest.
 */
const AHEAD = 40 * MINUTE;
/** An appointment that has just begun is still worth telling, for one written down at the last moment. */
const BEGUN = 10 * MINUTE;
const FORGOTTEN_AFTER = 4 * 60 * MINUTE;
/** From here until the morning nobody is woken for a timer. */
const NIGHT = '23:00';
/** Later than this the morning is over, and its notice would be noise. */
const MORNING_LASTS = 3 * 60 * MINUTE;
/** How many days before its due date a project is named. */
const DUE_IN = [3, 1, 0];

export interface NoticeFacts {
  now: number;
  timeZone: string;
  choices: NoticeChoices;
  /** Open tasks with a time, planned for today or tomorrow. */
  appointments: { id: string; title: string; date: LocalDate; time: string }[];
  running: { id: string; title: string; since: number } | null;
}

export interface MorningFacts {
  planned: number;
  late: number;
  /** The first appointment of the day. */
  first: { title: string; time: string } | null;
  /** Active projects with a due date, without the inbox. */
  projects: { id: string; name: string; dueDate: LocalDate }[];
  salaryMissing: boolean;
  payDay: number;
}

/** What to tell, without words. What was told once under its `key` is not told again. */
export type Due = { key: string } & (
  | { kind: 'appointment'; id: string; title: string; time: string }
  | { kind: 'timer'; id: string; title: string; hours: number }
  | { kind: 'morning'; planned: number; late: number; first: MorningFacts['first'] }
  | { kind: 'project'; id: string; name: string; days: number }
  | { kind: 'salary' }
);

export function dueNow({ now, timeZone, choices, appointments, running }: NoticeFacts): Due[] {
  const due: Due[] = [];
  if (choices.appointments) {
    for (const { id, title, date, time } of appointments) {
      const left = zonedInstant(date, time, timeZone) - now;
      if (left <= AHEAD && left >= -BEGUN) due.push({ kind: 'appointment', key: `appointment ${id} ${date} ${time}`, id, title, time });
    }
  }
  const clock = localTime(now, timeZone);
  const awake = clock >= choices.morningTime && clock < NIGHT;
  if (choices.timer && awake && running && now - running.since >= FORGOTTEN_AFTER) {
    due.push({ kind: 'timer', key: `timer ${running.id} ${running.since}`, id: running.id, title: running.title, hours: Math.floor((now - running.since) / (60 * MINUTE)) });
  }
  return due;
}

/** The morning has come, and is not over. */
export function isMorning({ now, timeZone, choices }: Pick<NoticeFacts, 'now' | 'timeZone' | 'choices'>): boolean {
  const since = now - zonedInstant(localDate(now, timeZone), choices.morningTime, timeZone);
  return since >= 0 && since < MORNING_LASTS;
}

export function dueInMorning(today: LocalDate, choices: NoticeChoices, { planned, late, first, projects, salaryMissing, payDay }: MorningFacts): Due[] {
  const due: Due[] = [];
  // A day with nothing in it is not worth a sound.
  if (choices.morning && planned + late > 0) due.push({ kind: 'morning', key: `morning ${today}`, planned, late, first });
  if (choices.reminders) {
    for (const { id, name, dueDate } of projects) {
      const days = daysBetween(today, dueDate);
      if (DUE_IN.includes(days)) due.push({ kind: 'project', key: `project ${id} ${dueDate} ${days}`, id, name, days });
    }
    if (salaryMissing) due.push({ kind: 'salary', key: `salary ${payMonth(payDay, today).start}` });
  }
  return due;
}
