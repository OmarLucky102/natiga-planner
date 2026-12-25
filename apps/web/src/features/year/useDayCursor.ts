import type { LocalDate, Year } from '@life/contract';
import { type RefObject, useEffect, useRef, useState } from 'react';

/**
 * The one day of the grid that Tab stops at. It follows the chosen day, and `focus` moves it from there.
 * It starts on today, or on the end of the year that is nearest to today.
 */
export function useDayCursor(year: Year, selected: LocalDate | undefined, grid: RefObject<HTMLElement | null>) {
  const [first, last] = [`${year.year}-01-01`, `${year.year}-12-31`];
  const inYear = (date: LocalDate) => date >= first && date <= last;

  const [moved, setMoved] = useState(selected);
  const [followed, setFollowed] = useState(selected);
  if (selected !== followed) {
    setFollowed(selected);
    if (selected) setMoved(selected);
  }
  const nearest = year.today < first ? first : year.today > last ? last : year.today;
  const active = moved && inYear(moved) ? moved : nearest;

  // The cell may belong to a month that is only drawn after the move.
  const focusing = useRef(false);
  useEffect(() => {
    if (!focusing.current) return;
    focusing.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${active}"]`)?.focus();
  }, [active, grid]);

  return {
    active,
    show: setMoved,
    /** Stays where it is at the edge of the year. */
    focus: (date: LocalDate) => {
      if (date === active || !inYear(date)) return;
      focusing.current = true;
      setMoved(date);
    },
  };
}
