import type { Task } from '@life/contract';
import { smoothList } from '@/lib/motion';
import { TaskRow } from './TaskRow';

interface TaskListProps {
  tasks: Task[];
  /** What the list is, for screen readers. */
  label: string;
  showProject?: boolean;
  showDay?: boolean;
}

/** Rows separated by lines. An empty list is the screen's to explain, with `EmptyNote`. */
export function TaskList({ tasks, label, ...row }: TaskListProps) {
  return (
    <ul ref={smoothList} aria-label={label} className="divide-y divide-dashed divide-line">
      {tasks.map((task) => <li key={task.id}><TaskRow task={task} {...row} /></li>)}
    </ul>
  );
}
