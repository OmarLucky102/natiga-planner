import type { Task } from '@life/contract';
import { Pause } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { useHourAlarm } from './useHourAlarm';
import { useShownTask } from '@/tasks/guesses';
import { LiveTimer } from '@/tasks/LiveTimer';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';

/** The running task, small, on every screen but Today, which shows it large. */
export function RunningNow() {
  const onToday = useLocation().pathname === '/';
  const today = useApi('today', undefined, { enabled: !onToday });
  const running = today.data?.running;
  if (!running) return null;
  return (
    <>
      <HourAlarm task={running} />
      {!onToday && <RunningTask key={running.id} task={running} />}
    </>
  );
}

function HourAlarm({ task }: { task: Task }) {
  const shown = useShownTask(task);
  useHourAlarm(shown.status === 'running' ? shown : undefined);
  return null;
}

function RunningTask({ task }: { task: Task }) {
  const { t } = useText();
  const { stop } = useTaskActions();
  const shown = useShownTask(task);
  if (shown.status !== 'running') return null;
  return (
    <section
      data-running-now
      aria-label={t('runningNow')}
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 flex h-14 min-w-0 items-center gap-3 border-t border-line bg-marker ps-4 pe-2 md:static md:h-auto md:rounded-control md:border-0 md:py-1 md:ps-3 md:pe-1"
    >
      <Link to={`/tasks/${shown.id}`} className="flex min-w-0 flex-1 py-2.5 underline-offset-4 hover:underline md:max-w-56">
        <bdi className="truncate">{shown.title}</bdi>
      </Link>
      <LiveTimer task={shown} className="font-semibold" />
      <Button size="sm" icon={Pause} aria-label={t('pauseTask', { title: shown.title })} onClick={() => void stop(shown)}>
        {t('pause')}
      </Button>
    </section>
  );
}
