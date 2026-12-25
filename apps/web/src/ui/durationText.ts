import type { Locale } from '@life/contract';
import i18next from 'i18next';
import { formatDuration } from '@/lib/format';

/** «1 س 20 د», "1h 20m", or "under a minute". */
export const durationText = (seconds: number, locale: Locale): string =>
  seconds < 60 ? i18next.t('common:underMinute') : formatDuration(seconds, locale);
