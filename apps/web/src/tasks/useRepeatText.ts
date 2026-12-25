import { addDays, type Repeat } from '@life/contract';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';

const A_SUNDAY = '2027-01-03';

/** The name of a weekday, 0 for Sunday. */
export function useWeekdayName() {
  const { locale } = useText();
  return (day: number) => formatDay(addDays(A_SUNDAY, day), locale, { weekday: 'long' });
}

/** The weekdays in the order of the account's week. */
export function useWeekdays(): number[] {
  const { weekStart } = useMe();
  return Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
}

/** A rule in words: «كل يوم», «كل أسبوع: الأحد، الأربعاء», «كل شهر يوم 5». */
export function useRepeatText() {
  const { t, locale } = useText();
  const nameOf = useWeekdayName();
  const week = useWeekdays();
  return (repeat: Repeat): string => {
    if (repeat.every === 'month') return t('repeat.monthly', { day: repeat.day });
    if (repeat.weekdays.length === 7) return t('repeat.daily');
    const days = week.filter((day) => repeat.weekdays.includes(day)).map(nameOf);
    return t('repeat.weekly', { days: days.join(locale === 'ar' ? '، ' : ', ') });
  };
}
