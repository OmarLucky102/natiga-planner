import { type LocalDate, type ProjectRef, zLocalDate, zYearParams, zYearQuery } from '@life/contract';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useToday } from '@/app/session';

/** All of the year when empty. */
export type YearFilter = { kind?: ProjectRef['kind']; projectId?: string };

export const passes = ({ kind, projectId }: YearFilter, project: ProjectRef) =>
  projectId ? project.id === projectId : !kind || project.kind === kind;

export const isYear = (year: number) => zYearParams.safeParse({ year }).success;

function addressOf(year: number | string, { kind, projectId }: YearFilter, day?: LocalDate) {
  const search = new URLSearchParams();
  if (projectId) search.set('projectId', projectId);
  else if (kind) search.set('kind', kind);
  if (day) search.set('day', day);
  return { pathname: `/year/${year}`, search: search.toString() };
}

/**
 * What the screen shows is all in its address: `/year/2027?day=2027-01-05`, with `kind` or `projectId` for a filter.
 * Whatever makes no sense in it is left out, and without a year it is this one.
 */
export function useYearAddress() {
  const today = useToday();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const given = zYearParams.safeParse(useParams());
  const year = given.success ? given.data.year : Number(today.slice(0, 4));

  const asked = zYearQuery.safeParse({ kind: search.get('kind') ?? undefined, projectId: search.get('projectId') ?? undefined });
  const { kind, projectId } = asked.success ? asked.data : {};
  const filter: YearFilter = projectId ? { projectId } : kind ? { kind } : {};

  const askedDay = zLocalDate.safeParse(search.get('day'));
  const day = askedDay.success && askedDay.data.startsWith(`${year}-`) ? askedDay.data : undefined;

  const go = (address: ReturnType<typeof addressOf>, replace: boolean) =>
    void navigate(address, { replace, preventScrollReset: true });

  return {
    year,
    filter,
    day,
    /** A new entry in the history, so that Back closes the day on a phone. */
    openDay: (date: LocalDate) => go(addressOf(date.slice(0, 4), filter, date), day !== undefined),
    closeDay: () => go(addressOf(year, filter), true),
    openYear: (next: number) => go(addressOf(next, filter), false),
    choose: (next: YearFilter) => go(addressOf(year, next, day), true),
  };
}
