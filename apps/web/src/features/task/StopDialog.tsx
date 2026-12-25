import { localDate, type Task } from '@life/contract';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { formatClock } from '@/lib/format';
import { useDayName } from '@/tasks/useDayName';
import { Dialog } from '@/ui/Dialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { Placeholder } from '@/ui/Placeholder';
import { SessionForm } from './SessionForm';

/** "I forgot to stop": ends the running session at the time the person gives. */
export function StopDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { t, locale } = useText('task');
  const { timeZone } = useMe();
  const dayName = useDayName();
  const query = useApi('getTask', { params: { id: task.id } });
  const running = query.data?.entries.find((entry) => entry.endedAt === null);
  const since = running && `${dayName(localDate(Date.parse(running.startedAt), timeZone))} ${formatClock(running.startedAt, locale, timeZone)}`;

  return (
    <Dialog open onOpenChange={onClose} title={t('session.stopTitle')} description={since && t('since', { time: since })}>
      {running && <SessionForm key={running.id} taskId={task.id} entry={running} stopping onClose={onClose} />}
      {!running && query.data && <p>{t('session.alreadyStopped')}</p>}
      {!query.data && (query.error
        ? <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />
        : <Placeholder lines={1} />)}
    </Dialog>
  );
}
