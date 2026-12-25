import type { DaySummary } from '@life/contract';
import clsx from 'clsx';
import { memo } from 'react';
import { CELL_LOOK, dayTone } from './dayLook';

interface DayCellProps {
  day: DaySummary;
  label: string;
  today: boolean;
  selected: boolean;
  tabStop: boolean;
  /** Where it sits in its row; without it, after the one before. */
  column?: number;
  className: string;
  children?: string;
}

/** One of up to 366, so it has no handlers of its own: the grid around it reads `data-day`. */
export const DayCell = memo(function DayCell({ day, label, today, selected, tabStop, column, className, children }: DayCellProps) {
  return (
    <button
      type="button"
      role="gridcell"
      data-day={day.date}
      aria-label={label}
      aria-selected={selected}
      aria-current={today ? 'date' : undefined}
      tabIndex={tabStop ? 0 : -1}
      style={{ gridColumnStart: column }}
      className={clsx(
        'min-w-0 rounded-cell hover:outline-1 hover:outline-ink focus-visible:z-10 focus-visible:outline-3',
        CELL_LOOK[dayTone(day)],
        today && 'border-2 border-ink',
        selected && 'relative z-10 outline-2 outline-offset-1 outline-ink',
        className,
      )}
    >
      {children}
    </button>
  );
});
