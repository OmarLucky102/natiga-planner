import { addDays, type LocalDate } from '@life/contract';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';
import { play } from '@/lib/sounds';
import { buttonStyle } from '@/ui/Button';
import { PageTitle } from '@/ui/PageTitle';

const turnPage = () => play('flip');

/** The two ways to look at the same week: the board to move tasks on, and the paper to fill in. */
export function WeekTitle({ start, view }: { start: LocalDate; view: 'board' | 'sheet' }) {
  const { t, locale } = useText('week');
  const today = useToday();
  // The project chosen beside the days stays chosen in another week.
  const { search } = useLocation();
  const end = addDays(start, 6);
  const thisWeek = today >= start && today <= end;
  const to = (date: LocalDate | undefined, as = view) => `/week${date ? `/${date}` : ''}${as === 'sheet' ? '/sheet' : ''}${as === 'board' ? search : ''}`;
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const name = (date: LocalDate) =>
    formatDay(date, locale, { day: 'numeric', month: 'long', year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
  const from = sameMonth ? formatDay(start, locale, { day: 'numeric' }) : name(start);

  return (
    <PageTitle title={t('range', { from, to: name(end) })}>
      <nav aria-label={t('views')} className="inline-flex rounded-control border border-line bg-sheet p-0.5">
        {(['board', 'sheet'] as const).map((each) => (
          <Link
            key={each}
            to={to(thisWeek ? undefined : start, each)}
            aria-current={each === view ? 'page' : undefined}
            className={clsx(
              'inline-flex h-10 items-center rounded-[6px] px-3 text-sm font-medium transition-colors md:h-8',
              each === view ? 'bg-pen/12 font-semibold text-pen' : 'text-soft hover:text-ink',
            )}
          >
            {t(`view.${each}`)}
          </Link>
        ))}
      </nav>
      <nav aria-label={t('move')} className="flex gap-2">
        <Link to={to(addDays(start, -7))} onClick={turnPage} aria-label={t('previous')} title={t('previous')} className={buttonStyle('quiet', 'sm')}>
          <ChevronLeft aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
        <Link to={to(undefined)} onClick={thisWeek ? undefined : turnPage} className={buttonStyle('quiet', 'sm')}>{t('thisWeek')}</Link>
        <Link to={to(addDays(start, 7))} onClick={turnPage} aria-label={t('next')} title={t('next')} className={buttonStyle('quiet', 'sm')}>
          <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
      </nav>
    </PageTitle>
  );
}
