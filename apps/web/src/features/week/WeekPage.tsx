import { addDays, type LocalDate, startOfWeek, zLocalDate } from '@life/contract';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';
import { buttonStyle } from '@/ui/Button';
import { PageTitle } from '@/ui/PageTitle';
import { WeekBoard } from './WeekBoard';

export default function WeekPage() {
  const { date } = useParams();
  const today = useToday();
  const { weekStart } = useMe();
  if (date !== undefined && !zLocalDate.safeParse(date).success) return <Navigate to="/week" replace />;
  const start = startOfWeek(date ?? today, weekStart);

  return (
    // Seven columns and a list beside them need more room than the other screens have.
    <div className="xl:mx-[calc(50%-min(50vw,48rem)+2rem)]">
      <WeekTitle start={start} />
      <WeekBoard start={start} />
    </div>
  );
}

function WeekTitle({ start }: { start: LocalDate }) {
  const { t, locale } = useText('week');
  const today = useToday();
  // The project chosen beside the days stays chosen in another week.
  const { search } = useLocation();
  const end = addDays(start, 6);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const name = (date: LocalDate) =>
    formatDay(date, locale, { day: 'numeric', month: 'long', year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
  const from = sameMonth ? formatDay(start, locale, { day: 'numeric' }) : name(start);

  return (
    <PageTitle title={t('range', { from, to: name(end) })}>
      <nav aria-label={t('move')} className="flex gap-2">
        <Link to={`/week/${addDays(start, -7)}${search}`} aria-label={t('previous')} title={t('previous')} className={buttonStyle('quiet', 'sm')}>
          <ChevronLeft aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
        <Link to={`/week${search}`} className={buttonStyle('quiet', 'sm')}>{t('thisWeek')}</Link>
        <Link to={`/week/${addDays(start, 7)}${search}`} aria-label={t('next')} title={t('next')} className={buttonStyle('quiet', 'sm')}>
          <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
      </nav>
    </PageTitle>
  );
}
