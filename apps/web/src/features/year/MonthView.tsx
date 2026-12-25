import { addDays, startOfWeek, type LocalDate, weekday } from '@life/contract';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';
import { IconButton } from '@/ui/IconButton';
import { DayCell } from './DayCell';
import { MonthPicture } from './MonthPicture';
import type { DaysProps } from './WeeksGrid';

/** The year on a phone: a small picture of all of it to choose a month from, and that month as a calendar. */
export function MonthView({ year, labels, active, selected, onShow }: DaysProps & { onShow: (date: LocalDate) => void }) {
  const { t, locale } = useText('year');
  const { weekStart } = useMe();
  const months = useMemo(
    () => Array.from({ length: 12 }, (_, month) => year.days.filter(({ date }) => Number(date.slice(5, 7)) === month + 1)),
    [year.days],
  );
  const chosen = Number(active.slice(5, 7)) - 1;
  const days = months[chosen] ?? [];
  const first = `${active.slice(0, 7)}-01`;
  const offset = (weekday(first) - weekStart + 7) % 7;
  const weeks = Math.ceil((offset + days.length) / 7);

  function show(month: number) {
    const start = `${year.year}-${String(month + 1).padStart(2, '0')}-01`;
    onShow(year.today.startsWith(start.slice(0, 7)) ? year.today : start);
  }

  return (
    <>
      <div role="group" aria-label={t('month.choose')} className="grid grid-cols-6">
        {months.map((of, month) => (
          <button
            key={month}
            type="button"
            aria-pressed={month === chosen}
            onClick={() => show(month)}
            className={clsx(
              'flex min-w-0 flex-col items-center gap-1 border-b-2 px-0.5 py-1.5 text-xs -outline-offset-2',
              month === chosen ? 'border-pen font-semibold text-pen' : 'border-transparent text-soft',
            )}
          >
            {formatDay(`${year.year}-${String(month + 1).padStart(2, '0')}-01`, locale, { month: 'short' })}
            <MonthPicture days={of} weekStart={weekStart} />
          </button>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <IconButton icon={ChevronLeft} flip label={t('month.previous')} disabled={chosen === 0} onClick={() => show(chosen - 1)} />
        <p aria-live="polite" className="text-lg font-semibold">{formatDay(first, locale, { month: 'long', year: 'numeric' })}</p>
        <IconButton icon={ChevronRight} flip label={t('month.next')} disabled={chosen === 11} onClick={() => show(chosen + 1)} />
      </div>
      <div aria-hidden className="grid grid-cols-7 gap-0.5 py-1 text-center text-xs text-soft">
        {Array.from({ length: 7 }, (_, column) => (
          <span key={column}>{formatDay(addDays(startOfWeek(first, weekStart), column), locale, { weekday: 'narrow' })}</span>
        ))}
      </div>
      <div role="grid" aria-label={t('month.gridLabel', { month: formatDay(first, locale, { month: 'long', year: 'numeric' }) })} className="grid gap-0.5">
        {Array.from({ length: weeks }, (_, week) => (
          <div key={week} role="row" className="grid grid-cols-7 gap-0.5">
            {days.map((day, index) => Math.floor((offset + index) / 7) === week && (
              <DayCell
                key={day.date}
                day={day}
                label={labels.get(day.date) ?? day.date}
                today={day.date === year.today}
                selected={day.date === selected}
                tabStop={day.date === active}
                column={((offset + index) % 7) + 1}
                className="h-11 leading-none font-semibold"
              >
                {String(index + 1)}
              </DayCell>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
