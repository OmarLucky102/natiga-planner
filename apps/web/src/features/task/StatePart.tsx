import { localDate, type TaskDetail } from '@life/contract';
import { Check, ExternalLink, Pause, Play, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { formatClock } from '@/lib/format';
import { useShownTask } from '@/tasks/guesses';
import { LiveTimer } from '@/tasks/LiveTimer';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button, buttonStyle } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { ProjectMark } from '@/ui/ProjectMark';
import { FinishTimeDialog } from './FinishTimeDialog';

/** Where the task stands, and what can be done with it now. */
export function StatePart({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const actions = useTaskActions();
  const shown = useShownTask(task);
  const { title } = task;
  const running = shown.status === 'running';
  const done = shown.status === 'done';

  return (
    <section aria-label={t('state')} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-3 py-4 sm:px-4">
      <div className="min-w-0 flex-1 basis-56">
        <ProjectMark project={task.project} className="text-sm text-soft" />
        {done && shown.completedAt && <Finished task={task} at={shown.completedAt} />}
        <Worked task={shown} />
      </div>
      <div className="flex flex-wrap gap-2">
        {task.url && (
          <a href={task.url} target="_blank" rel="noreferrer" className={buttonStyle()}>
            <ExternalLink aria-hidden className="size-4 rtl:-scale-x-100" />
            {t('openLink')}
          </a>
        )}
        {!done && (
          <Button
            look="primary"
            icon={running ? Pause : Play}
            aria-label={t(running ? 'common:pauseTask' : 'common:startTask', { title })}
            onClick={() => void (running ? actions.stop(task) : actions.start(task))}
          >
            {t(running ? 'common:pause' : 'common:start')}
          </Button>
        )}
        {/* The same button before and after, so the keyboard stays on it. */}
        <Button
          icon={done ? RotateCcw : Check}
          aria-label={done ? undefined : t('common:finishTask', { title })}
          onClick={() => void (done ? actions.reopen(task) : actions.complete(task))}
        >
          {t(done ? 'reopen' : 'common:finish')}
        </Button>
      </div>
    </section>
  );
}

function Finished({ task, at }: { task: TaskDetail; at: string }) {
  const { t, locale } = useText('task');
  const { timeZone } = useMe();
  const dayName = useDayName();
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
      <p className="flex items-center gap-1.5 font-semibold">
        <Check aria-hidden className="size-5 shrink-0 text-green" />
        {t('finishedAt', { day: dayName(localDate(Date.parse(at), timeZone)), time: formatClock(at, locale, timeZone) })}
      </p>
      {/* Not while the server is still being told that it is finished. */}
      {task.completedAt && <Button size="sm" onClick={() => setAsking(true)}>{t('finishTime.change')}</Button>}
      {asking && task.completedAt && <FinishTimeDialog task={task} completedAt={task.completedAt} onClose={() => setAsking(false)} />}
    </div>
  );
}

function Worked({ task }: { task: ReturnType<typeof useShownTask> }) {
  const { t, locale } = useText('task');
  const estimate = task.plannedMinutes === null ? undefined : durationText(task.plannedMinutes * 60, locale);
  if (task.status === 'running') {
    return (
      <p className="flex flex-wrap items-baseline gap-x-2 pt-1">
        <LiveTimer task={task} className="text-3xl font-semibold" />
        {estimate && <span className="text-sm text-soft">{t('common:ofEstimate', { estimate })}</span>}
      </p>
    );
  }
  if (task.trackedSeconds === 0) return task.status === 'done' ? null : <p>{t('notStarted')}</p>;
  const time = durationText(task.trackedSeconds, locale);
  return <p>{estimate ? t('common:trackedOfEstimate', { time, estimate }) : t('common:tracked', { time })}</p>;
}
