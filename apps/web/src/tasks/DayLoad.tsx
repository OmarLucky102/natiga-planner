import type { Task } from '@life/contract';
import { TriangleAlert } from 'lucide-react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { serverNow } from '@/lib/api';
import { durationText } from '@/ui/durationText';

type Planned = Pick<Task, 'plannedMinutes'> & Partial<Pick<Task, 'trackedSeconds' | 'runningSince'>>;

interface DayLoadProps {
  /** Still to be done on that day. */
  tasks: Planned[];
  /** What has already been worked that day, on anything. */
  workedSeconds?: number;
  className?: string;
}

/** What is left of an estimate after the work already done. */
function left({ plannedMinutes, trackedSeconds = 0, runningSince }: Planned): number {
  const running = runningSince ? Math.max(0, (serverNow() - Date.parse(runningSince)) / 1000) : 0;
  return Math.max(0, (plannedMinutes ?? 0) * 60 - trackedSeconds - running);
}

/** How much time a day still needs by the estimates, and whether that is more than fits in one. */
export function DayLoad({ tasks, workedSeconds = 0, className }: DayLoadProps) {
  const { t, locale } = useText();
  const { dayMinutes } = useMe();
  const needed = tasks.reduce((total, task) => total + left(task), 0);
  if (needed < 60) return null;
  const unknown = tasks.filter((task) => task.plannedMinutes === null).length;
  const over = dayMinutes === null ? 0 : needed + workedSeconds - dayMinutes * 60;
  return (
    <p className={className}>
      <span>{t('load.needs', { time: durationText(needed, locale) })}</span>
      {over >= 60 && (
        <strong className="flex items-center gap-1 font-semibold text-ink">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {t('load.over', { time: durationText(over, locale) })}
        </strong>
      )}
      {unknown > 0 && <span>{t('load.unknown', { count: unknown })}</span>}
    </p>
  );
}
