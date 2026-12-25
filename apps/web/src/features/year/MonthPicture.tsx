import { type DaySummary, weekday } from '@life/contract';
import { memo } from 'react';
import { DOT_LOOK, dayTone } from './dayLook';

/** A month as small squares, laid out like the calendar it opens. One path for each look keeps twelve of them light. */
export const MonthPicture = memo(function MonthPicture({ days, weekStart }: { days: DaySummary[]; weekStart: number }) {
  const offset = days[0] ? (weekday(days[0].date) - weekStart + 7) % 7 : 0;
  const paths = new Map<string, string>();
  days.forEach((day, index) => {
    const look = DOT_LOOK[dayTone(day)];
    const [x, y] = [((offset + index) % 7) * 7 + 0.5, Math.floor((offset + index) / 7) * 7 + 0.5];
    paths.set(look, `${paths.get(look) ?? ''}M${x} ${y}h5v5h-5z`);
  });
  return (
    <svg aria-hidden viewBox="0 0 48 41" className="w-full max-w-16 rtl:-scale-x-100">
      {[...paths].map(([look, path]) => <path key={look} d={path} className={look} />)}
    </svg>
  );
});
