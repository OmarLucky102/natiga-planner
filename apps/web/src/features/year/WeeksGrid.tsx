import { addDays, type LocalDate, startOfWeek, weekday, type Year } from '@life/contract';
import clsx from 'clsx';
import { memo } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';
import { DayCell } from './DayCell';

export interface DaysProps {
  year: Year;
  /** Each day in words. */
  labels: ReadonlyMap<LocalDate, string>;
  active: LocalDate;
  selected?: LocalDate;
}

/** The whole year, a column for each week. Runs in the reading direction of the page. */
export const WeeksGrid = memo(function WeeksGrid({ year, labels, active, selected }: DaysProps) {
  const { t, locale } = useText('year');
  const { weekStart } = useMe();
  const first = `${year.year}-01-01`;
  const offset = (weekday(first) - weekStart + 7) % 7;
  const weeks = Math.ceil((offset + year.days.length) / 7);
  // The names of the days are in the first column.
  const columnOf = (index: number) => Math.floor((offset + index) / 7) + 2;

  return (
    <div
      role="grid"
      aria-label={t('gridLabel', { year: year.year })}
      className="grid gap-0.5 md:gap-[3px]"
      style={{ gridTemplateColumns: `auto repeat(${weeks}, minmax(0, 1fr))` }}
    >
      {/* Every cell says its own date, so the names around the grid are only for the eye. */}
      <div aria-hidden className="col-span-full grid grid-cols-subgrid pb-1 text-xs text-soft">
        {year.days.map(({ date }, index) => date.endsWith('-01') && (
          <span key={date} className="row-start-1 whitespace-nowrap" style={{ gridColumnStart: columnOf(index) }}>
            {formatDay(date, locale, { month: 'short' })}
          </span>
        ))}
      </div>
      {Array.from({ length: 7 }, (_, row) => (
        <div key={row} role="row" className="col-span-full grid grid-cols-subgrid">
          <span aria-hidden className={clsx('-my-2 self-center pe-2 text-xs leading-none text-soft', row % 2 === 1 && 'max-lg:invisible')}>
            {formatDay(addDays(startOfWeek(first, weekStart), row), locale, { weekday: 'short' })}
          </span>
          {year.days.map((day, index) => (offset + index) % 7 === row && (
            <DayCell
              key={day.date}
              day={day}
              label={labels.get(day.date) ?? day.date}
              today={day.date === year.today}
              selected={day.date === selected}
              tabStop={day.date === active}
              column={columnOf(index)}
              className="aspect-square w-full"
            />
          ))}
        </div>
      ))}
    </div>
  );
});
