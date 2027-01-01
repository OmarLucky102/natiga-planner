import { GLASSES, type LocalDate } from '@life/contract';
import clsx from 'clsx';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { useSteps } from './useSteps';

const DROPS = Array.from({ length: GLASSES }, (_, index) => index + 1);

/** Eight glasses. Pressing a drop fills up to it. */
export function Water({ date, stored }: { date: LocalDate; stored: number }) {
  const { t } = useText('sheet');
  const today = useToday();
  const dayName = useDayName();
  const { mutateAsync } = useAction('saveDayPage', { scope: { id: `water ${date}` } });
  const { count, press } = useSteps(stored, (water) => mutateAsync({ params: { date }, body: { water } }));
  return (
    <div role="group" aria-label={`${t('waterOf', { count })}، ${dayName(date)}`} className="flex px-1 pb-1">
      {DROPS.map((drop) => {
        const full = drop <= count;
        return (
          <button
            key={drop}
            type="button"
            disabled={date > today}
            aria-label={t('waterOf', { count: drop })}
            aria-pressed={full}
            onClick={() => press(drop)}
            className="group flex h-11 min-w-0 flex-1 items-center justify-center rounded-control -outline-offset-4 active:[&>svg]:opacity-70 disabled:cursor-default disabled:opacity-50"
          >
            <svg aria-hidden viewBox="0 0 20 24" className="h-6 w-5 overflow-visible stroke-[1.5] transition-opacity">
              <path
                d="M10 1.5C13 6.5 17 10.5 17 15.2a7 7 0 0 1-14 0C3 10.5 7 6.5 10 1.5Z"
                strokeLinejoin="round"
                className={clsx('transition-colors', full ? 'fill-(--area-blue) stroke-(--area-blue)' : 'fill-transparent stroke-line-strong group-enabled:group-hover:stroke-(--area-blue)')}
              />
              <path d="M6.6 15.4a3.6 3.6 0 0 0 2.6 3.3" strokeLinecap="round" className={clsx('fill-none stroke-sheet transition-opacity', !full && 'opacity-0')} />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
