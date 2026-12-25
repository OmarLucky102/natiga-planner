import { addDays, type LocalDate, type Task } from '@life/contract';
import { Calendar } from 'lucide-react';
import { useRef, useState } from 'react';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useShownTask } from '@/tasks/guesses';
import { PickDayDialog } from '@/tasks/PickDayDialog';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { Menu, MenuChoice } from '@/ui/Menu';
import { useToast } from '@/ui/Toasts';
import { useChangeTask } from './useChangeTask';

/**
 * A menu and not a date box: typing into one passes through other valid dates on the way, and each of those would be
 * saved as a postponement.
 */
export function DayField({ task }: { task: Task }) {
  const { t } = useText();
  const today = useToday();
  const dayName = useDayName();
  const toast = useToast();
  const { move } = useTaskActions();
  const change = useChangeTask(task.id);
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const { plannedDate, status } = useShownTask(task);
  const tomorrow = addDays(today, 1);
  const late = status !== 'done' && plannedDate !== null && plannedDate < today;

  function pick(day: LocalDate | null) {
    // Moving is for open tasks; the day of a finished one is only a note about it.
    if (status !== 'done') void move([task], day);
    else change.mutate({ params: { id: task.id }, body: { plannedDate: day } }, { onError: (failure) => toast({ text: errorText(failure) }) });
  }

  return (
    <div className="grid content-start gap-1">
      <span aria-hidden className="text-sm font-medium">{t('day')}</span>
      <Menu
        align="start"
        trigger={
          <Button ref={trigger} icon={Calendar} className="justify-start">
            <span className="sr-only">{t('day')}: </span>
            {plannedDate === null ? t('noDay') : dayName(plannedDate)}
          </Button>
        }
      >
        <MenuChoice checked={plannedDate === today} onSelect={() => pick(today)}>{t('today')}</MenuChoice>
        <MenuChoice checked={plannedDate === tomorrow} onSelect={() => pick(tomorrow)}>{t('tomorrow')}</MenuChoice>
        <MenuChoice checked={plannedDate === null} onSelect={() => pick(null)}>{t('noDay')}</MenuChoice>
        <MenuChoice
          checked={plannedDate !== null && plannedDate !== today && plannedDate !== tomorrow}
          onSelect={() => setAsking(true)}
        >
          {t('pickDay')}
        </MenuChoice>
      </Menu>
      {late && <p className="text-sm text-red">{t('lateSince', { day: dayName(plannedDate) })}</p>}
      <PickDayDialog open={asking} onOpenChange={setAsking} day={plannedDate} onPick={pick} returnFocus={trigger} />
    </div>
  );
}
