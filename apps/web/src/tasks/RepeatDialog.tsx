import { type Repeat, type Task, weekday, zRepeat } from '@life/contract';
import clsx from 'clsx';
import { type FormEvent, type RefObject, useState } from 'react';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { westernDigits } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { Field, Input, Select } from '@/ui/Field';
import { useWeekdayName, useWeekdays } from './useRepeatText';
import { useTaskActions } from './useTaskActions';

type Kind = 'day' | 'week' | 'month' | 'never';
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

interface RepeatDialogProps {
  task: Task;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** On which days a task comes back. Starts from its rule, or from the day it is planned for. */
export function RepeatDialog({ task, onClose, returnFocus }: RepeatDialogProps) {
  const { t } = useText();
  return (
    <Dialog open onOpenChange={onClose} title={t('repeat.title')} description={t('repeat.how')} returnFocus={returnFocus}>
      <RepeatForm task={task} onClose={onClose} />
    </Dialog>
  );
}

function RepeatForm({ task, onClose }: { task: Task; onClose: () => void }) {
  const { t } = useText();
  const today = useToday();
  const { setRepeat } = useTaskActions();
  const nameOf = useWeekdayName();
  const week = useWeekdays();
  const { repeat } = task;
  const from = task.plannedDate && task.plannedDate > today ? task.plannedDate : today;

  const [kind, setKind] = useState<Kind>(kindOf(repeat));
  const [weekdays, setWeekdays] = useState(repeat?.every === 'week' && repeat.weekdays.length < 7 ? repeat.weekdays : [weekday(from)]);
  const [monthDay, setMonthDay] = useState(String(repeat?.every === 'month' ? repeat.day : Number(from.slice(8))));
  const [wrong, setWrong] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const checked = zRepeat.nullable().safeParse(
      kind === 'never' ? null
        : kind === 'month' ? { every: 'month', day: Number(westernDigits(monthDay.trim()) || NaN) }
          : { every: 'week', weekdays: kind === 'day' ? EVERY_DAY : weekdays },
    );
    setWrong(!checked.success);
    if (!checked.success) return;
    setSaving(true);
    const saved = await setRepeat(task, checked.data);
    setSaving(false);
    if (saved) onClose();
  }

  const toggle = (day: number) => {
    setWrong(false);
    setWeekdays((days) => (days.includes(day) ? days.filter((other) => other !== day) : [...days, day]));
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
      <Field label={t('repeat.kind')}>
        <Select value={kind} onChange={(event) => { setKind(event.target.value as Kind); setWrong(false); }}>
          <option value="day">{t('repeat.daily')}</option>
          <option value="week">{t('repeat.chosenDays')}</option>
          <option value="month">{t('repeat.everyMonth')}</option>
          {repeat && <option value="never">{t('repeat.stop')}</option>}
        </Select>
      </Field>
      {kind === 'week' && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('repeat.days')}</legend>
          <div className="flex flex-wrap gap-2">
            {week.map((day) => {
              const chosen = weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => toggle(day)}
                  className={clsx('h-11 rounded-control border px-3 text-sm font-medium md:h-9', chosen ? 'border-pen-fill bg-pen-fill text-on-pen' : 'border-line-strong bg-sheet')}
                >
                  {nameOf(day)}
                </button>
              );
            })}
          </div>
          {wrong && <p role="alert" className="pt-1 text-sm font-medium">{t('repeat.wrongDays')}</p>}
        </fieldset>
      )}
      {kind === 'month' && (
        <Field label={t('repeat.monthDay')} hint={t('repeat.monthDayHint')} error={wrong ? t('repeat.wrongMonthDay') : undefined}>
          <Input value={monthDay} onChange={(event) => { setMonthDay(event.target.value); setWrong(false); }} inputMode="numeric" autoComplete="off" />
        </Field>
      )}
      <DialogActions>
        <Button onClick={onClose}>{t('cancel')}</Button>
        <Button type="submit" look="primary" busy={saving}>{t('save')}</Button>
      </DialogActions>
    </form>
  );
}

function kindOf(repeat: Repeat | null): Kind {
  if (!repeat) return 'week';
  if (repeat.every === 'month') return 'month';
  return repeat.weekdays.length === 7 ? 'day' : 'week';
}
