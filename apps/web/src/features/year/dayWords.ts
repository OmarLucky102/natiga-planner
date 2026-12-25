import type { DaySummary, LocalDate, Locale } from '@life/contract';
import type { useText } from '@/i18n';
import { formatDayLong } from '@/lib/format';
import { durationText } from '@/ui/durationText';

/** A day in one line, spoken and shown: «الثلاثاء 14 سبتمبر، 3 س 20 د، خلصت 4 مهام». `t` is of the year texts. */
export function dayWords(day: DaySummary, today: LocalDate, t: ReturnType<typeof useText>['t'], locale: Locale): string {
  const words = [formatDayLong(day.date, locale)];
  if (day.date === today) words.push(t('common:today'));
  if (day.state === 'active') {
    if (day.trackedSeconds > 0 || day.doneCount === 0) words.push(durationText(day.trackedSeconds, locale));
    if (day.doneCount > 0) words.push(t('day.done', { count: day.doneCount }));
  } else if (day.state === 'future' && day.plannedCount > 0) {
    words.push(t('day.planned', { count: day.plannedCount }));
  } else {
    words.push(t(`day.${day.state}`));
  }
  return words.join(t('comma'));
}
