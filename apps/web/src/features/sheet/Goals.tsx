import type { GoalKind, LocalDate, WeekGoal } from '@life/contract';
import clsx from 'clsx';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { smoothList } from '@/lib/motion';
import { IconButton } from '@/ui/IconButton';
import { GoalDialog } from './GoalDialog';
import { useSteps } from './useSteps';

interface GoalsProps {
  kind: GoalKind;
  goals: WeekGoal[];
  start: LocalDate;
  /** The week has ended, so what was not reached will not be. */
  over: boolean;
}

export function Goals({ kind, goals, start, over }: GoalsProps) {
  const { t } = useText('sheet');
  const [open, setOpen] = useState<WeekGoal | 'new'>();
  const mine = goals.filter((goal) => goal.kind === kind);
  return (
    <div className="px-3 pt-2 sm:px-4">
      <div className="flex min-h-11 items-center justify-between">
        <h3 className="text-sm font-semibold text-soft">{t(`kind.${kind}`)}</h3>
        <IconButton icon={Plus} label={t('addGoalTo', { kind: t(`kind.${kind}`) })} onClick={() => setOpen('new')} className="-me-2" />
      </div>
      {mine.length === 0 && <p className="pb-1 text-sm text-soft">{t(`empty.${kind}`)}</p>}
      <ul ref={smoothList} aria-label={t(`kind.${kind}`)} className="divide-y divide-dashed divide-line empty:hidden">
        {mine.map((goal) => <Goal key={goal.id} goal={goal} over={over} onEdit={() => setOpen(goal)} />)}
      </ul>
      {open && <GoalDialog start={start} kind={kind} goal={open === 'new' ? undefined : open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

/** One circle for each time, and for a limit one more, for when it is passed. */
function Goal({ goal, over, onEdit }: { goal: WeekGoal; over: boolean; onEdit: () => void }) {
  const { t } = useText('sheet');
  const { id, title, target, atMost } = goal;
  const { mutateAsync } = useAction('updateWeekGoal', { scope: { id: `goal ${id}` } });
  const { count, press } = useSteps(goal.done, (done) => mutateAsync({ params: { id }, body: { done } }));
  const verdict = verdictOf({ ...goal, done: count }, over);
  const circles = Array.from({ length: target + Number(atMost) }, (_, index) => index + 1);
  return (
    <li className="py-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <button type="button" onClick={onEdit} aria-label={t('goal.editGoal', { title })} className="min-h-11 min-w-0 text-start md:min-h-9 underline-offset-4 [overflow-wrap:anywhere] hover:underline">
          <bdi>{title}</bdi>
        </button>
        <span className="flex gap-2 text-sm text-soft">
          {verdict && <span className={clsx('font-semibold', verdict.look)}>{t(verdict.text)}</span>}
          <span>{atMost ? t('atMost', { count: target }) : <bdi dir="ltr">{count}/{target}</bdi>}</span>
        </span>
      </div>
      <div role="group" aria-label={t('stepsOf', { title, done: count, target })} className="-mx-1.5 flex flex-wrap">
        {circles.map((step) => {
          const full = step <= count;
          const beyond = step > target;
          return (
            <button
              key={step}
              type="button"
              aria-pressed={full}
              aria-label={beyond ? t('over') : t('stepsOf', { title, done: step, target })}
              title={beyond ? t('over') : undefined}
              onClick={() => press(step)}
              className="group inline-flex size-11 items-center justify-center rounded-control -outline-offset-4 active:[&>span]:opacity-70 md:size-9"
            >
              <span
                className={clsx(
                  'inline-flex size-6 items-center justify-center rounded-full border-2 text-xs font-bold transition',
                  full ? (beyond ? 'border-high bg-high' : atMost ? 'border-soft bg-soft' : 'border-green bg-green') : 'border-line-strong group-hover:border-ink',
                  beyond && 'border-dashed',
                  beyond && (full ? 'text-on-ink' : 'text-soft'),
                )}
              >
                {beyond && <span aria-hidden>+</span>}
              </span>
            </button>
          );
        })}
      </div>
    </li>
  );
}

/** What can already be said about a goal. Until its week ends, one that is under way has no verdict. */
export function verdictOf({ done, target, atMost }: Pick<WeekGoal, 'done' | 'target' | 'atMost'>, over: boolean) {
  if (atMost) {
    if (done > target) return { text: 'passed', look: 'text-high' };
    if (over) return { text: 'kept', look: 'text-green' };
    return done === target ? { text: 'atLimit', look: 'text-ink' } : undefined;
  }
  if (done >= target) return { text: 'reached', look: 'text-green' };
  return over ? { text: 'notReached', look: 'text-soft' } : undefined;
}
