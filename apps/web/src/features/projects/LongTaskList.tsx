import type { Task } from '@life/contract';
import { TaskList } from '@/tasks/TaskList';
import { InSteps } from './InSteps';

/** The tasks of one project. */
export function LongTaskList({ tasks, ...list }: { tasks: Task[]; label: string; showDay?: boolean }) {
  return <InSteps items={tasks}>{(shown) => <TaskList tasks={shown} showProject={false} {...list} />}</InSteps>;
}
