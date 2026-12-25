import type { Project } from '@life/contract';
import { useState } from 'react';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { ErrorNote } from '@/ui/ErrorNote';
import { Placeholder } from '@/ui/Placeholder';
import { FoldMark } from './FoldMark';
import { LongTaskList } from './LongTaskList';

/** Folded away, and not asked for before it is opened. */
export function FinishedTasks({ project }: { project: Project }) {
  const { t } = useText('projects');
  const [open, setOpen] = useState(false);
  const query = useApi('listTasks', { query: { projectId: project.id, state: 'done' } }, { enabled: open });
  const title = t('finishedTasks', { number: project.doneTasks });
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-12 items-center px-3 font-semibold -outline-offset-2 hover:bg-sunk sm:px-4"><FoldMark />{title}</summary>
      <div className="border-t border-line">
        {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
        {query.data && <LongTaskList tasks={query.data} label={title} />}
        {!query.data && !query.error && <Placeholder />}
      </div>
    </details>
  );
}
