import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { ErrorNote } from '@/ui/ErrorNote';
import { IconButton } from '@/ui/IconButton';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { Views } from '@/ui/Views';
import { brainPath } from '@/features/brain/dots';
import { DayFrame } from './DayFrame';
import { Filters } from './Filters';
import { Totals } from './Totals';
import { useWide } from './useWide';
import { isYear, useYearAddress } from './useYearAddress';
import { YearGrid } from './YearGrid';

export default function YearPage() {
  const { t } = useText('year');
  const { year, filter, day, openDay, closeDay, openYear, choose } = useYearAddress();
  const query = useApi('year', { params: { year }, query: filter });
  const wide = useWide();
  const grid = useRef<HTMLDivElement>(null);
  const cell = useRef<HTMLElement>(null);

  // Closing the day takes the pressed button away, so the focus goes back to the day it was about.
  useEffect(() => {
    if (day) {
      cell.current = grid.current?.querySelector<HTMLElement>(`[data-day="${day}"]`) ?? null;
    } else if (wide) {
      if (document.activeElement === document.body) cell.current?.focus();
      cell.current = null;
    }
  }, [day, wide, query.data]);

  return (
    <>
      <PageTitle title={t('title', { year })}>
        <Views
          label={t('brain:views')}
          views={[{ name: t('brain:view.year'), to: `/year/${year}`, current: true }, { name: t('brain:view.brain'), to: brainPath(day ? { kind: 'day', id: day } : undefined), current: false }]}
        />
        <IconButton icon={ChevronLeft} flip label={t('previousYear', { year: year - 1 })} disabled={!isYear(year - 1)} onClick={() => openYear(year - 1)} />
        <IconButton icon={ChevronRight} flip label={t('nextYear', { year: year + 1 })} disabled={!isYear(year + 1)} onClick={() => openYear(year + 1)} />
      </PageTitle>
      <Sheet>
        <SheetPart className="grid gap-2 px-3 py-2 sm:px-4">
          <Filters filter={filter} onChoose={choose} />
          {query.data && <Totals year={query.data} />}
        </SheetPart>
        {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
        {query.data && (
          // Another year or filter is on its way: this one stays in place, but no longer answers.
          <div
            ref={grid}
            inert={query.isPlaceholderData}
            className={clsx('px-1 py-3 transition-opacity sm:px-4', query.isPlaceholderData && 'opacity-50 delay-150')}
          >
            <YearGrid year={query.data} selected={day} onSelect={openDay} />
          </div>
        )}
        {!query.data && !query.error && <Placeholder lines={4} />}
        {day && (
          <DayFrame
            date={day}
            filter={filter}
            wide={wide}
            onStep={openDay}
            onClose={closeDay}
            onShowAll={() => choose({})}
            returnFocus={cell}
          />
        )}
      </Sheet>
    </>
  );
}
