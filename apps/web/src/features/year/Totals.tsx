import type { Year } from '@life/contract';
import { useText } from '@/i18n';
import { durationText } from '@/ui/durationText';

/** The year in one sentence. */
export function Totals({ year: { year, today, totals } }: { year: Year }) {
  const { t, locale } = useText('year');
  const thisYear = Number(today.slice(0, 4));
  if (totals.activeDays === 0 && totals.missedDays === 0) {
    return <p className="text-soft">{t(year < thisYear ? 'totals.nothing' : 'totals.nothingYet')}</p>;
  }
  const parts = [
    totals.trackedSeconds > 0 && t('common:tracked', { time: durationText(totals.trackedSeconds, locale) }),
    t('day.done', { count: totals.doneCount }),
    t('totals.longest', { count: totals.longestStreak }),
    // A streak that is still going on belongs to this year only.
    year === thisYear && t('totals.current', { count: totals.currentStreak }),
    t('totals.missed', { count: totals.missedDays }),
  ];
  return <p className="first-letter:uppercase">{parts.filter(Boolean).join(t('comma'))}.</p>;
}
