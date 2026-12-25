import type { Task } from '@life/contract';

/** What is lost with a task, for the question before deleting it. */
export const deleteText = (t: (key: string) => string, task: Task): string =>
  [
    task.repeat && t('common:repeat.deleteText'),
    t(task.trackedSeconds > 0 || task.runningSince ? 'common:deleteTrackedTaskText' : 'common:deleteTaskText'),
  ].filter(Boolean).join(' ');
