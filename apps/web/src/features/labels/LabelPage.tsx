import { type Label, zId } from '@life/contract';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { FoldMark } from '@/features/projects/FoldMark';
import { InSteps } from '@/features/projects/InSteps';
import { ProjectList } from '@/features/projects/ProjectList';
import { useText } from '@/i18n';
import { LabelChip } from '@/labels/LabelChip';
import { useApi } from '@/lib/data';
import { TaskList } from '@/tasks/TaskList';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';

/** Everything that has one label. */
export default function LabelPage() {
  const { t } = useText('labels');
  const { id } = useParams();
  const labels = useApi('listLabels');
  const label = labels.data?.find((each) => each.id === id);
  if (!zId.safeParse(id).success || (labels.data && !label && !labels.isFetching)) return <NotFoundPage />;
  return (
    <>
      <PageTitle title={label?.name ?? t('common:loading')} />
      <Sheet>
        {labels.error && <ErrorNote failure={labels.error} onRetry={() => void labels.refetch()} busy={labels.isFetching} />}
        {!label && !labels.error && <Placeholder lines={4} />}
        {label && <Others labels={labels.data ?? []} current={label} />}
        {/* Another label is another list: nothing of the one before stays on screen. */}
        {label && <Labelled key={label.id} label={label} />}
      </Sheet>
    </>
  );
}

/** All the labels, to go from one to another. */
function Others({ labels, current }: { labels: Label[]; current: Label }) {
  const { t } = useText('labels');
  return (
    <nav aria-label={t('title')} className="flex flex-wrap gap-2 px-3 py-2.5 sm:px-4">
      {labels.map((label) => (
        <Link
          key={label.id}
          to={`/labels/${label.id}`}
          replace
          aria-current={label.id === current.id ? 'page' : undefined}
          className="inline-flex min-h-11 items-center rounded-control border border-transparent px-1.5 hover:bg-sunk aria-[current=page]:border-pen md:min-h-9"
        >
          <LabelChip label={label} />
        </Link>
      ))}
    </nav>
  );
}

function Labelled({ label }: { label: Label }) {
  const { t } = useText('labels');
  const [doneOpen, setDoneOpen] = useState(false);
  const projects = useApi('listProjects', {});
  const open = useApi('listTasks', { query: { labelId: label.id, state: 'open' } });
  const done = useApi('listTasks', { query: { labelId: label.id, state: 'done' } }, { enabled: doneOpen });
  const having = projects.data?.filter((project) => project.labels.some(({ id }) => id === label.id)) ?? [];

  return (
    <>
      {projects.error && <ErrorNote failure={projects.error} onRetry={() => void projects.refetch()} busy={projects.isFetching} />}
      {having.length > 0 && <SheetPart title={t('projects')}><ProjectList projects={having} label={t('projects')} /></SheetPart>}
      <SheetPart title={t('openTasks')}>
        {open.error && <ErrorNote failure={open.error} onRetry={() => void open.refetch()} busy={open.isFetching} />}
        {!open.data && !open.error && <Placeholder />}
        {open.data?.length === 0 && <EmptyNote>{t('noOpenTasks')}</EmptyNote>}
        {open.data && open.data.length > 0 && <InSteps items={open.data}>{(shown) => <TaskList tasks={shown} label={t('openTasks')} showDay />}</InSteps>}
      </SheetPart>
      <details onToggle={(event) => setDoneOpen(event.currentTarget.open)}>
        <summary className="flex min-h-12 items-center px-3 font-semibold -outline-offset-2 hover:bg-sunk sm:px-4"><FoldMark />{t('doneTasks')}</summary>
        <div className="border-t border-line">
          {done.error && <ErrorNote failure={done.error} onRetry={() => void done.refetch()} busy={done.isFetching} />}
          {!done.data && !done.error && <Placeholder />}
          {done.data?.length === 0 && <EmptyNote>{t('noDoneTasks')}</EmptyNote>}
          {done.data && done.data.length > 0 && <InSteps items={done.data}>{(shown) => <TaskList tasks={shown} label={t('doneTasks')} />}</InSteps>}
        </div>
      </details>
    </>
  );
}
