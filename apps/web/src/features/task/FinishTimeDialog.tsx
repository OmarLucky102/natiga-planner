import { localDate, localTime, type Task } from '@life/contract';
import { type FormEvent, useState } from 'react';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { serverNow } from '@/lib/api';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Input } from '@/ui/Field';
import { useWrongFields } from '@/ui/useWrongFields';
import { instantOf } from './times';
import { useChangeTask } from './useChangeTask';

/** Corrects when a finished task was finished. */
export function FinishTimeDialog({ task, completedAt, onClose }: { task: Task; completedAt: string; onClose: () => void }) {
  const { t } = useText('task');
  const { timeZone } = useMe();
  const today = useToday();
  const [day, setDay] = useState(() => localDate(Date.parse(completedAt), timeZone));
  const [time, setTime] = useState(() => localTime(Date.parse(completedAt), timeZone));
  const { form, wrong, setWrong } = useWrongFields();
  const change = useChangeTask(task.id);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!day || !time) {
      setWrong([day ? '' : 'day', time ? '' : 'time']);
      return;
    }
    const finished = instantOf(day, time, timeZone, completedAt);
    if (finished > serverNow()) {
      setWrong(['future']);
      return;
    }
    setWrong([]);
    change.mutate({ params: { id: task.id }, body: { completedAt: new Date(finished).toISOString() } }, { onSuccess: onClose });
  }

  const timeError = wrong.includes('time') ? t('wrong.time') : wrong.includes('future') ? t('common:errors.ENTRY_IN_FUTURE') : undefined;
  return (
    <Dialog open onOpenChange={onClose} title={t('finishTime.title')}>
      <form ref={form} onSubmit={submit} noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common:day')} error={wrong.includes('day') ? t('wrong.day') : undefined}>
            <Input type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} />
          </Field>
          <Field label={t('finishTime.time')} error={timeError}>
            <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </Field>
        </div>
        {change.error && <ErrorNote failure={change.error} />}
        <DialogActions>
          <Button onClick={onClose}>{t('common:cancel')}</Button>
          <Button type="submit" look="primary" busy={change.isPending}>{t('common:save')}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
