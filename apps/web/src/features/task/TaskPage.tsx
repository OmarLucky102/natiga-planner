import { type TaskDetail, zId } from '@life/contract';
import { useState } from 'react';
import { useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { IdeasPart } from '@/features/brain/IdeaList';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { ErrorNote } from '@/ui/ErrorNote';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { DeletePart } from './DeletePart';
import { DetailsPart } from './DetailsPart';
import { SessionsPart } from './SessionsPart';
import { StatePart } from './StatePart';

export default function TaskPage() {
  const { id = '' } = useParams();
  // Keyed: what was typed about one task must never be saved to another.
  return zId.safeParse(id).success ? <OneTask key={id} id={id} /> : <NotFoundPage />;
}

function OneTask({ id }: { id: string }) {
  const { t } = useText('task');
  const { data: task, error, isFetching, refetch } = useApi('getTask', { params: { id } });
  const [deleted, setDeleted] = useState(false);
  if (error?.code === 'NOT_FOUND' && !deleted) return <NotFoundPage />;

  return (
    <>
      <PageTitle title={task?.title ?? t('title')} />
      <Sheet>
        {error && !deleted && <ErrorNote failure={error} onRetry={() => void refetch()} busy={isFetching} />}
        {!task && !error && <Placeholder lines={5} />}
        {task && (
          <>
            <StatePart task={task} />
            <DetailsPart task={task} />
            <IdeasPart about={{ kind: 'task', id: task.id, name: task.title }} />
            <SessionsPart task={task} />
            {task.postponements.length > 0 && <Postponements task={task} />}
            <DeletePart task={task} onDeleted={() => setDeleted(true)} />
          </>
        )}
      </Sheet>
    </>
  );
}

function Postponements({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const dayName = useDayName();
  return (
    <SheetPart title={t('postponements')}>
      <ul aria-label={t('postponements')} className="divide-y divide-dashed divide-line">
        {task.postponements.map(({ fromDate, toDate }) => (
          <li key={fromDate} className="px-3 py-2.5 sm:px-4">
            {toDate === null
              ? t('takenOff', { from: dayName(fromDate) })
              : t('postponedTo', { from: dayName(fromDate), to: dayName(toDate) })}
          </li>
        ))}
      </ul>
    </SheetPart>
  );
}
