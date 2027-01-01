import type { Day, LocalDate } from '@life/contract';
import clsx from 'clsx';
import { Link } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { Button, buttonStyle } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { Placeholder } from '@/ui/Placeholder';
import { DayIdeas } from '@/features/brain/DayIdeas';
import { DayGroup } from './DayGroup';
import { Untouched } from './Untouched';
import { passes, type YearFilter } from './useYearAddress';

interface DayDetailsProps {
  date: LocalDate;
  /** The same as the grid's, so that a day here says what its cell said. */
  filter: YearFilter;
  onShowAll: () => void;
}

export function DayDetails({ date, filter, onShowAll }: DayDetailsProps) {
  const query = useApi('day', { params: { date } });
  // The day before stays until this one arrives, but must not pass for it.
  const stale = query.data !== undefined && query.data.date !== date;
  return (
    <div aria-busy={stale}>
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && (
        <div inert={stale} className={clsx('divide-y divide-dashed divide-line transition-opacity', stale && 'opacity-50 delay-150')}>
          <Parts day={query.data} filter={filter} onShowAll={onShowAll} />
          <DayIdeas day={query.data} />
        </div>
      )}
      {!query.data && !query.error && <Placeholder />}
    </div>
  );
}

function Parts({ day, filter, onShowAll }: { day: Day; filter: YearFilter; onShowAll: () => void }) {
  const { t, locale } = useText('year');
  const projects = useApi('listProjects', {}).data;
  const groups = day.groups.filter(({ project }) => passes(filter, project));
  const untouched = day.untouched.filter(({ project }) => passes(filter, project));
  const hidden = groups.length < day.groups.length || untouched.length < day.untouched.length;

  const trackedSeconds = hidden ? groups.reduce((sum, group) => sum + group.trackedSeconds, 0) : day.trackedSeconds;
  const doneCount = groups.flatMap((group) => group.tasks).filter((task) => task.doneThatDay).length;
  const total = [
    (trackedSeconds > 0 || doneCount === 0) && t('common:tracked', { time: durationText(trackedSeconds, locale) }),
    doneCount > 0 && t('day.done', { count: doneCount }),
  ].filter(Boolean).join(t('comma'));

  return (
    <>
      {groups.length > 0 && <p className="px-4 pb-2 text-lg font-semibold first-letter:uppercase">{total}</p>}
      {groups.map((group) => (
        <DayGroup
          key={group.project.id}
          group={group}
          url={projects?.find(({ id }) => id === group.project.id)?.url ?? null}
          date={day.date}
        />
      ))}
      {untouched.length > 0 && <Untouched tasks={untouched} date={day.date} />}
      {groups.length === 0 && untouched.length === 0 && (hidden ? <EmptyNote>{t('details.emptyFiltered')}</EmptyNote> : <Empty date={day.date} />)}
      {hidden && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-soft">
          {t('details.onlyFiltered')}
          <Button size="sm" onClick={onShowAll}>{t('details.showAll')}</Button>
        </div>
      )}
    </>
  );
}

function Empty({ date }: { date: LocalDate }) {
  const { t } = useText('year');
  const today = useToday();
  if (date < today) return <EmptyNote>{t('details.emptyPast')}</EmptyNote>;
  if (date === today) {
    return <EmptyNote action={<Link to="/" className={buttonStyle()}>{t('details.openToday')}</Link>}>{t('details.emptyToday')}</EmptyNote>;
  }
  return <EmptyNote action={<Link to={`/week/${date}`} className={buttonStyle()}>{t('details.openWeek')}</Link>}>{t('details.emptyFuture')}</EmptyNote>;
}
