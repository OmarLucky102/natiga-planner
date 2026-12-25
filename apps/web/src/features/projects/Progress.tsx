import type { Project } from '@life/contract';
import { useText } from '@/i18n';

/** «12 من 40 درس» over a thin ruled line, inked as far as the work has come. */
export function Progress({ project: { kind, doneTasks, totalTasks } }: { project: Pick<Project, 'kind' | 'doneTasks' | 'totalTasks'> }) {
  const { t } = useText('projects');
  const share = totalTasks === 0 ? 0 : (doneTasks / totalTasks) * 100;
  return (
    <div>
      <p className="text-sm">{t(kind === 'course' ? 'lessons' : 'tasks', { count: totalTasks, done: doneTasks })}</p>
      <div aria-hidden className="mt-1 h-1.5 border-b border-line-strong">
        <div className="h-full bg-green" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}
