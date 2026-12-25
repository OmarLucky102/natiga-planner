import { addDays, type LocalDate } from '@life/contract';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatDayLong } from '@/lib/format';

/** `const dayName = useDayName()`: "Today", "Tomorrow", or the date, with its year when that is not this year. */
export function useDayName(): (date: LocalDate) => string {
  const { t, locale } = useText();
  const today = useToday();
  return (date) => {
    if (date === today) return t('today');
    if (date === addDays(today, 1)) return t('tomorrow');
    if (date === addDays(today, -1)) return t('yesterday');
    const long = formatDayLong(date, locale);
    return date.slice(0, 4) === today.slice(0, 4) ? long : `${long} ${date.slice(0, 4)}`;
  };
}
