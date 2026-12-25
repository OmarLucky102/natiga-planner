import type { LocalDate } from '@life/contract';
import { useEffect } from 'react';
import { useToday } from '@/app/session';

const SOON = 5_000;

/** Today. `loaded` is the day that the screen's data is about: while it is another day, `reload` is called. */
export function useTurningDay(loaded: LocalDate | undefined, reload: () => void): LocalDate {
  const today = useToday();
  const behind = loaded !== undefined && loaded !== today;

  useEffect(() => {
    if (!behind) return;
    reload();
    // The server may be offline, or its clock a second short of midnight.
    const again = setInterval(reload, SOON);
    return () => clearInterval(again);
  }, [behind]);

  return today;
}
