import type { Task } from '@life/contract';
import { useEffect, useEffectEvent } from 'react';
import { useText } from '@/i18n';
import { serverNow } from '@/lib/api';
import { play } from '@/lib/sounds';
import { useToast } from '@/ui/Toasts';

const HOUR = 3_600_000;
/** A device that slept through the moment is not told about it hours later. */
const TOO_LATE = 5 * 60_000;

/** Rings once when the running task has been running for an hour without a pause, on whatever screen the person is. */
export function useHourAlarm(running: Task | undefined): void {
  const { t } = useText();
  const toast = useToast();
  const ring = useEffectEvent((at: number) => {
    if (!running || serverNow() - at > TOO_LATE) return;
    play('hour');
    toast({ text: t('hourPassed', { title: running.title }) });
  });
  const since = running?.runningSince;

  useEffect(() => {
    if (!since) return;
    const at = Date.parse(since) + HOUR;
    const left = at - serverNow();
    // It was passed before the app was opened.
    if (left <= 0) return;
    const alarm = setTimeout(() => ring(at), left);
    return () => clearTimeout(alarm);
  }, [since]);
}
