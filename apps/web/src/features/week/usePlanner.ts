import type { LocalDate, Task, Week } from '@life/contract';
import { useShownTasks } from '@/tasks/guesses';

/**
 * Where every task of the screen belongs now, with moves the server has not confirmed yet. `loose` are the loaded
 * tasks without a day of the project `projectId`.
 */
export function usePlanner(week: Week | undefined, loose: Task[] | undefined, projectId: string | undefined) {
  const placed: { task: Task; day: LocalDate | null }[] =
    week?.days.flatMap(({ date, tasks }) => tasks.map((task) => ({ task, day: date }))) ?? [];
  // For a moment after a move one list is fresh and the other is not, and both have the task.
  const known = new Set(placed.map(({ task }) => task.id));
  for (const task of loose ?? []) if (!known.has(task.id)) placed.push({ task, day: null });

  const tasks = useShownTasks(placed.map(({ task }) => task));
  // A finished task can stand on the day it was finished without being planned for it, so only a move changes its place.
  const dayOf = (task: Task, index: number) => {
    const loaded = placed[index];
    return loaded && loaded.task.plannedDate === task.plannedDate ? loaded.day : task.plannedDate;
  };

  return {
    tasks,
    on: (date: LocalDate) => tasks.filter((task, index) => dayOf(task, index) === date),
    unplanned: tasks.filter((task, index) => dayOf(task, index) === null && task.project.id === projectId),
  };
}
