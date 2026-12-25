import type { Label, LocalDate, Priority, Task } from '@life/contract';
import { useSyncExternalStore } from 'react';
import { serverNow } from '@/lib/api';

/**
 * What tasks will look like once the server agrees. A guess is laid over the loaded data while its request is under
 * way, on every screen that shows the task, and taken away when fresh data has arrived or the server refused.
 */
interface Guess {
  status?: 'running' | 'paused' | 'done' | 'open';
  plannedDate?: LocalDate | null;
  priority?: Priority;
  labels?: Label[];
  at: number;
}

let guesses: ReadonlyMap<string, Guess> = new Map();
/** Only one task runs, so starting one pauses the others. */
let others: { except: string; guess: Guess } | undefined;
const listeners = new Set<() => void>();

function publish(next: ReadonlyMap<string, Guess>) {
  guesses = next;
  const starting = [...next].findLast(([, guess]) => guess.status === 'running');
  others = starting && { except: starting[0], guess: { status: 'paused', at: starting[1].at } };
  for (const listener of listeners) listener();
}

/** Returns how to take the guess back. A later guess about the same task is left alone. */
export function guess(ids: string[], what: Omit<Guess, 'at'>): () => void {
  const made: Guess = { ...what, at: serverNow() };
  const next = new Map(guesses);
  for (const id of ids) {
    next.delete(id);
    next.set(id, made);
  }
  publish(next);
  return () => {
    const mine = ids.filter((id) => guesses.get(id) === made);
    if (mine.length > 0) publish(new Map([...guesses].filter(([id]) => !mine.includes(id))));
  };
}

const guessAbout = (task: Task) =>
  guesses.get(task.id) ?? (task.runningSince && others?.except !== task.id ? others?.guess : undefined);

function paused(task: Task, at: number): Task {
  if (!task.runningSince) return task;
  const session = Math.max(0, Math.floor((at - Date.parse(task.runningSince)) / 1000));
  return { ...task, status: 'started', runningSince: null, trackedSeconds: task.trackedSeconds + session };
}

/** Changes nothing when the loaded data already says the same. */
function apply(task: Task, guessed: Guess | undefined): Task {
  if (!guessed) return task;
  const at = new Date(guessed.at).toISOString();
  const { plannedDate = task.plannedDate, priority = task.priority, labels = task.labels } = guessed;
  const placed = plannedDate === task.plannedDate && priority === task.priority && labels === task.labels
    ? task
    : { ...task, plannedDate, priority, labels };
  switch (guessed.status) {
    case 'running':
      return task.status === 'running' ? placed : { ...placed, status: 'running', runningSince: at, completedAt: null };
    case 'paused':
      return paused(placed, guessed.at);
    case 'done':
      return task.status === 'done' ? placed : { ...paused(placed, guessed.at), status: 'done', completedAt: at };
    case 'open':
      return task.status === 'done' ? { ...placed, status: task.trackedSeconds > 0 ? 'started' : 'todo', completedAt: null } : placed;
    case undefined:
      return placed;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The task as the person sees it at this moment, for deciding what a press means. */
export const asShown = (task: Task): Task => apply(task, guessAbout(task));

/** The task as it should be shown now, with what the person just did to it. */
export function useShownTask(task: Task): Task {
  return apply(task, useSyncExternalStore(subscribe, () => guessAbout(task)));
}

/** The same for many tasks at once, for a screen that sorts them by day or by status. */
export function useShownTasks(tasks: Task[]): Task[] {
  const now = useSyncExternalStore(subscribe, () => guesses);
  return now.size === 0 ? tasks : tasks.map(asShown);
}
