import type { Task } from '@life/contract';
import { Check, Pause } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { serverNow } from '@/lib/api';
import { KindChip, kindOf, LabelLink } from '@/labels/LabelChip';
import { gently } from '@/lib/motion';
import { LiveTimer } from '@/tasks/LiveTimer';
import { PriorityMark } from '@/tasks/PriorityMark';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { ProjectMark } from '@/ui/ProjectMark';

/** What is being worked on now, large. */
export function RunningPanel({ task }: { task: Task }) {
  const { t, locale } = useText();
  const actions = useTaskActions();
  const panel = useRef<HTMLElement>(null);
  const { title, runningSince } = task;

  useEffect(() => {
    // Just started from a row further down, which is gone from there: show where it went.
    const justNow = runningSince !== null && serverNow() - Date.parse(runningSince) < 2000;
    if (justNow) panel.current?.scrollIntoView({ block: 'nearest', behavior: gently() });
  }, [task.id]);

  return (
    <section
      ref={panel}
      aria-label={t('runningNow')}
      className="flex scroll-mt-4 !bg-marker flex-wrap items-center gap-x-6 gap-y-2 px-3 py-3 sm:px-4 sm:py-4"
    >
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-sm text-soft">{t('runningNow')}</h2>
        <Link to={`/tasks/${task.id}`} className="block text-lg font-semibold underline-offset-4 [overflow-wrap:anywhere] hover:underline">
          <bdi>{title}</bdi>
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
          <PriorityMark priority={task.priority} />
          <KindChip kind={kindOf(task.project)} />
          <ProjectMark project={task.project} />
          {task.labels.map((label) => <LabelLink key={label.id} label={label} />)}
        </div>
      </div>
      <div className="flex min-w-0 basis-full flex-wrap items-center justify-end gap-2 sm:basis-auto">
        <span className="me-auto sm:me-3">
          {/* Not in Markazi: its digits differ in width, and the clock would tremble. */}
          <LiveTimer task={task} className="text-3xl leading-none font-semibold" />
          {task.plannedMinutes !== null && (
            <span className="block text-sm text-soft">{t('ofEstimate', { estimate: durationText(task.plannedMinutes * 60, locale) })}</span>
          )}
        </span>
        <Button look="primary" icon={Pause} aria-label={t('pauseTask', { title })} onClick={() => void actions.stop(task)}>{t('pause')}</Button>
        <Button icon={Check} aria-label={t('finishTask', { title })} onClick={() => void actions.complete(task)}>{t('finish')}</Button>
      </div>
    </section>
  );
}
