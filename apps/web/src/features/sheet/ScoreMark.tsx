import type { DayScore } from '@life/contract';
import clsx from 'clsx';
import { useText } from '@/i18n';
import { gradeOf } from './scores';

/** The result as a teacher writes it: a number with a circle around it by hand, and the grade beside it. */
export function ScoreMark({ score, graded, big = false }: { score: DayScore; graded: boolean; big?: boolean }) {
  const { t } = useText('sheet');
  const grade = gradeOf(score);
  const { planned, done, extra } = score;
  return (
    <span className={clsx('inline-flex items-center gap-2 font-hand text-pen', big ? 'text-2xl' : 'text-base')}>
      <span className="sr-only">
        {t('score', { done, planned })}{extra > 0 && ` ${t('extra', { count: extra })}`}{graded && `. ${t(`grade.${grade.word}`)}`}
      </span>
      {graded && (
        <span aria-hidden className="inline-flex items-baseline gap-1.5">
          <span className={big ? 'text-base' : 'text-sm'}>{t(`grade.${grade.word}`)}</span>
          <bdi dir="ltr" className="font-medium">{grade.letter}</bdi>
        </span>
      )}
      <span aria-hidden dir="ltr" className={clsx('relative inline-flex items-center justify-center', big ? 'h-14 min-w-24 px-4' : 'h-9 min-w-14 px-2.5')}>
        <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible fill-none stroke-current">
          <path
            d="M62 5C30 1 5 13 4 31c-1 17 22 26 50 25 27-1 43-12 42-28C95 12 70 3 40 7"
            pathLength={1}
            strokeDasharray="1 1"
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className={clsx('transition-opacity duration-200', graded ? 'opacity-100' : 'opacity-35')}
          />
        </svg>
        {done}/{planned}{extra > 0 && <span className="text-[0.75em]">+{extra}</span>}
      </span>
    </span>
  );
}
