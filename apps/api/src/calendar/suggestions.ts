import type { AttentionItem, Suggestion, Task } from '@life/contract';

const MAX_SUGGESTIONS = 3;
/** What a task without an estimate is taken to need. */
const UNKNOWN_SECONDS = 30 * 60;

export interface SuggestionInput {
  /** Open tasks without a day that are worth one, from `CalendarReader.waiting`. */
  waiting: Task[];
  /** Open tasks of today. */
  planned: Task[];
  /** Late tasks have to be settled first. */
  hasLate: boolean;
  /** Already said about these, with a button of its own. */
  attention: AttentionItem[];
  workedSeconds: number;
  /** How long the user works in a day. Null: no limit. */
  dayMinutes: number | null;
  /** Until midnight. */
  secondsLeft: number;
}

const ORDER = ['started', 'important', 'next'] as const;
const reasonFor = (task: Task): Suggestion['reason'] =>
  task.trackedSeconds > 0 ? 'started' : task.priority === 'high' ? 'important' : 'next';

const needs = ({ plannedMinutes, trackedSeconds }: Task) =>
  plannedMinutes === null ? UNKNOWN_SECONDS : Math.max(0, plannedMinutes * 60 - trackedSeconds);

/** What could still be done today, all of it together within the time that is left. */
export function suggestTasks({ waiting, planned, hasLate, attention, workedSeconds, dayMinutes, secondsLeft }: SuggestionInput): Suggestion[] {
  if (hasLate) return [];
  const taken = planned.reduce((total, task) => total + needs(task), 0);
  let room = Math.min(secondsLeft, dayMinutes === null ? Infinity : dayMinutes * 60 - workedSeconds) - taken;

  const named = new Set(attention.flatMap((item) => ('project' in item ? [item.project.id] : 'task' in item ? [item.task.id] : [])));
  const found = waiting
    .filter((task) => !named.has(task.id) && !named.has(task.project.id))
    .map((task) => ({ task, reason: reasonFor(task) }))
    .sort((a, b) => ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason));

  const suggestions: Suggestion[] = [];
  for (const suggestion of found) {
    const { task } = suggestion;
    if (suggestions.length === MAX_SUGGESTIONS) break;
    // One from each project, so that no project takes all the places. The tasks in the inbox have nothing in common.
    if (!task.project.isInbox && suggestions.some((other) => other.task.project.id === task.project.id)) continue;
    if (needs(task) > room) continue;
    room -= needs(task);
    suggestions.push(suggestion);
  }
  return suggestions;
}
