import type { Locale } from '@life/contract';
import { useText } from '@/i18n';
import { westernDigits } from '@/lib/format';

const formats = new Map<Locale, Intl.NumberFormat>();
function format(locale: Locale): Intl.NumberFormat {
  let found = formats.get(locale);
  if (!found) formats.set(locale, (found = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { maximumFractionDigits: 2 })));
  return found;
}

/** Hundredths as money: «1,250.5 جنيه». */
export function useAmountText() {
  const { t, locale } = useText('money');
  return (amount: number) => t('amount', { number: format(locale).format(amount / 100) });
}

/** What was typed, in hundredths. Undefined when it is not an amount above zero. */
export function parseAmount(text: string): number | undefined {
  const plain = westernDigits(text).replace(/[\s,٬]/g, '').replace('٫', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(plain)) return undefined;
  return Math.round(Number(plain) * 100) || undefined;
}

/** For a field: without separators, so that it can be edited. */
export const amountInput = (amount: number) => String(Math.abs(amount) / 100);
