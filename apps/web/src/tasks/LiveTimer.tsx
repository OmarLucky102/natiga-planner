import type { Task } from '@life/contract';
import clsx from 'clsx';
import { useEffect, useReducer } from 'react';
import { serverNow } from '@/lib/api';
import { formatTimer } from '@/lib/format';

interface LiveTimerProps {
  task: Pick<Task, 'trackedSeconds' | 'runningSince'>;
  className?: string;
}

/** All the time worked on a task, ticking while it runs. Only this element renders again each second. */
export function LiveTimer({ task, className }: LiveTimerProps) {
  const [, tick] = useReducer((ticks: number) => ticks + 1, 0);
  const elapsed = task.runningSince ? Math.max(0, serverNow() - Date.parse(task.runningSince)) : 0;

  useEffect(() => {
    if (!task.runningSince) return;
    const next = setTimeout(tick, 1000 - (elapsed % 1000));
    return () => clearTimeout(next);
  });

  return (
    // The timer role is not read out on every change.
    <span role="timer" dir="ltr" className={clsx('inline-block tabular-nums', className)}>
      {formatTimer(task.trackedSeconds + elapsed / 1000)}
    </span>
  );
}
