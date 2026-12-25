import type { Project, Task } from '@life/contract';
import type { ReactNode } from 'react';
import { useText } from '@/i18n';
import { AddTaskLine } from '@/tasks/AddTaskLine';
import { EmptyNote } from '@/ui/EmptyNote';
import { Placeholder } from '@/ui/Placeholder';
import { SheetPart } from '@/ui/Sheet';
import { AddLessons } from './AddLessons';
import { LongTaskList } from './LongTaskList';

interface OpenTasksProps {
  project: Project;
  /** Missing while they are loading, or when that failed. */
  tasks?: Task[];
  /** What went wrong, if anything. */
  children?: ReactNode;
}

export function OpenTasks({ project, tasks, children }: OpenTasksProps) {
  const { t } = useText('projects');
  const isCourse = project.kind === 'course';
  const title = t(isCourse ? 'openLessons' : 'openTasks');
  return (
    <SheetPart title={title}>
      {isCourse ? <AddLessons courseId={project.id} /> : <AddTaskLine day={null} project={project} />}
      <div className="border-t border-line">
        {children}
        {tasks && tasks.length > 0 && <LongTaskList tasks={tasks} label={title} showDay />}
        {tasks?.length === 0 && <EmptyNote>{t(isCourse ? 'noOpenLessons' : 'noOpenTasks')}</EmptyNote>}
        {!tasks && !children && <Placeholder />}
      </div>
    </SheetPart>
  );
}
