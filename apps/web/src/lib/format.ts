import type { LocalDate, Locale } from '@life/contract';

/** Gregorian, and Western digits in both languages. */
const tag = (locale: Locale) => (locale === 'ar' ? 'ar-EG-u-nu-latn-ca-gregory' : 'en-GB-u-nu-latn-ca-gregory');

const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(locale: Locale, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options);
  let found = cache.get(key);
  if (!found) cache.set(key, (found = new Intl.DateTimeFormat(tag(locale), options)));
  return found;
}

/** Formats a calendar day. The day is already local, so it is read and written as UTC and never shifts. */
export function formatDay(date: LocalDate, locale: Locale, options: Intl.DateTimeFormatOptions): string {
  return formatter(locale, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/** «الثلاثاء 14 سبتمبر» */
export const formatDayLong = (date: LocalDate, locale: Locale) =>
  `${formatDay(date, locale, { weekday: 'long' })} ${formatDay(date, locale, { day: 'numeric', month: 'long' })}`;

/** Clock time of an instant in the user's time zone. */
export const formatClock = (instant: string | number, locale: Locale, timeZone: string) =>
  formatter(locale, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(new Date(instant));

/** The clock time of a plan, `15:30`: «3:30 م». */
export const formatTime = (time: string, locale: Locale) => formatClock(`2000-01-01T${time}:00Z`, locale, 'UTC');

/** «1 س 20 د», "1h 20m". Under a minute reads as «أقل من دقيقة» through the caller's empty check. */
export function formatDuration(seconds: number, locale: Locale): string {
  const minutes = Math.floor(seconds / 60);
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  const [hour, minute] = locale === 'ar' ? [' س', ' د'] : ['h', 'm'];
  if (h === 0) return `${m}${minute}`;
  return m === 0 ? `${h}${hour}` : `${h}${hour} ${m}${minute}`;
}

/** A ticking timer: `0:07`, `42:05`, `1:03:20`. Always read left to right. */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** «٣٠» to "30". Fields for numbers are text fields: a number field refuses Arabic digits. */
export const westernDigits = (text: string) => text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
