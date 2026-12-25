import { dayOfYear, daysInYear, type LocalDate } from '@life/contract';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';

/**
 * The leaf of the wall calendar, the one loud thing in the app. Beside the work on a desk; on phones it lies on its
 * side, so that the running task and the first rows stay in view.
 */
export function Leaf({ day }: { day: LocalDate }) {
  const { t, locale } = useText('today');
  const print = (options: Intl.DateTimeFormatOptions) => formatDay(day, locale, options);

  return (
    <div className="overflow-clip rounded-card border border-line bg-sheet md:sticky md:top-6">
      <Binding />
      <h1 className="sr-only">{print({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h1>
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 px-4 pt-3 pb-2.5 md:block md:px-5 md:pt-4 md:pb-3 md:text-center">
        <p aria-hidden className="self-end font-print text-3xl leading-none font-semibold md:text-5xl md:leading-tight">
          {print({ weekday: 'long' })}
        </p>
        {/* Digits in Markazi are half as tall as its line, so the line is cut down to them. */}
        <p
          aria-hidden
          className="col-start-1 row-span-3 row-start-1 font-print text-[6.5rem] leading-[0.62] font-bold md:my-5 md:text-[14rem]"
        >
          {print({ day: 'numeric' })}
        </p>
        <p aria-hidden className="font-print text-2xl leading-tight font-medium md:text-4xl">{print({ month: 'long', year: 'numeric' })}</p>
        <p className="text-sm text-soft md:mt-3 md:border-t md:border-line md:pt-3">
          {t('dayOfYear', { day: dayOfYear(day), days: daysInYear(Number(day.slice(0, 4))) })}
        </p>
      </div>
    </div>
  );
}

/** The green strip that holds the block of leaves: two staples, and the holes along which a leaf is torn off. */
function Binding() {
  return (
    <div aria-hidden className="relative flex h-6 items-center justify-around bg-green pb-1 md:h-10">
      <Staple />
      <Staple />
      <div className="absolute inset-x-0 -bottom-[3px] h-1.5 bg-[radial-gradient(circle,var(--sheet)_2.5px,transparent_3px)] bg-[length:12px_6px] bg-repeat-x" />
    </div>
  );
}

const Staple = () => <span className="h-[3px] w-7 rounded-full border-b border-ink/40 bg-on-ink/85 md:w-9" />;
