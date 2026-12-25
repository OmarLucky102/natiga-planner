import { localDate, localTime, type TimeEntry } from '@life/contract';
import { type FormEvent, useState } from 'react';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { serverNow } from '@/lib/api';
import { useAction } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { Button } from '@/ui/Button';
import { DialogActions } from '@/ui/Dialog';
import { durationText } from '@/ui/durationText';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Input } from '@/ui/Field';
import { useWrongFields } from '@/ui/useWrongFields';
import { endDayOf, instantOf } from './times';

interface SessionFormProps {
  taskId: string;
  /** The session to correct. Without one, a new session is added. */
  entry?: TimeEntry;
  /** Asks only when the running session ended. */
  stopping?: boolean;
  onClose: () => void;
}

/**
 * A session as local days and clock times. An end earlier than the start is on the next day, so a night needs no
 * second date. That date is only asked for when the recorded session does not follow this, such as one left running for days.
 */
export function SessionForm({ taskId, entry, stopping = false, onClose }: SessionFormProps) {
  const { t, locale } = useText('task');
  const { timeZone } = useMe();
  const today = useToday();
  const dayName = useDayName();
  const { form, wrong, setWrong } = useWrongFields();

  const [first] = useState(() => {
    const start = entry && Date.parse(entry.startedAt);
    const end = entry?.endedAt ? Date.parse(entry.endedAt) : undefined;
    const day = start === undefined ? today : localDate(start, timeZone);
    const from = start === undefined ? '' : localTime(start, timeZone);
    const to = end === undefined ? '' : localTime(end, timeZone);
    const endDay = end === undefined ? undefined : localDate(end, timeZone);
    return { day, from, to, endDay: endDay === endDayOf(day, from, to) ? undefined : endDay };
  });
  const [day, setDay] = useState(first.day);
  const [from, setFrom] = useState(first.from);
  const [to, setTo] = useState(first.to);
  const [askedEndDay, setAskedEndDay] = useState(first.endDay);

  const start = day && from ? instantOf(day, from, timeZone, entry?.startedAt) : undefined;
  const endDay = askedEndDay ?? (day && endDayOf(day, from, to));
  const end = start !== undefined && endDay && to ? instantOf(endDay, to, timeZone, entry?.endedAt) : undefined;

  const mayRunOn = entry?.endedAt === null && !stopping;
  const lasts = start !== undefined && end !== undefined && end > start ? durationText((end - start) / 1000, locale) : undefined;
  const length = lasts && (endDay === day ? t('session.length', { time: lasts }) : t('session.lengthOverMidnight', { time: lasts, day: dayName(endDay) }));

  const creating = useAction('createEntry', { onSuccess: onClose });
  const updating = useAction('updateEntry', { onSuccess: onClose });
  const { error, isPending } = entry ? updating : creating;

  function findWrong(): string[] {
    const missing = [
      day ? '' : 'day',
      from ? '' : 'from',
      to || mayRunOn ? '' : 'to',
      askedEndDay === '' && to ? 'endDay' : '',
    ].filter(Boolean);
    if (missing.length > 0) return missing;
    const now = serverNow();
    if (start !== undefined && start > now) return ['fromFuture'];
    if (end !== undefined && !lasts) return ['order'];
    return end !== undefined && end > now ? ['toFuture'] : [];
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = findWrong();
    setWrong(found);
    if (found.length > 0 || start === undefined) return;
    const startedAt = new Date(start).toISOString();
    const endedAt = end === undefined ? undefined : new Date(end).toISOString();
    if (entry) updating.mutate({ params: { id: entry.id }, body: { startedAt, endedAt } });
    else if (endedAt) creating.mutate({ params: { id: taskId }, body: { startedAt, endedAt } });
  }

  const future = t('common:errors.ENTRY_IN_FUTURE');
  const says = (texts: Record<string, string>) => texts[wrong.find((name) => name in texts) ?? ''];

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <div className="grid grid-cols-2 gap-3">
        {!stopping && (
          <>
            <Field label={t('session.day')} error={says({ day: t('wrong.day') })} className="col-span-2">
              <Input type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} />
            </Field>
            <Field label={t('session.from')} error={says({ from: t('wrong.time'), fromFuture: future })}>
              <Input type="time" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
          </>
        )}
        <Field label={t('session.to')} error={says({ to: t('wrong.end'), order: t('wrong.sameTime'), toFuture: future })}>
          <Input type="time" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        {askedEndDay !== undefined && (
          <Field label={t('session.endDay')} error={says({ endDay: t('wrong.day') })} className="col-span-2">
            <Input type="date" max={today} value={askedEndDay} onChange={(event) => setAskedEndDay(event.target.value)} />
          </Field>
        )}
      </div>
      <p className="mt-2 min-h-6 text-sm text-soft">{length ?? (mayRunOn && !to && t('session.mayRunOn'))}</p>
      {error && <ErrorNote failure={error} />}
      <DialogActions>
        <Button onClick={onClose}>{t('common:cancel')}</Button>
        <Button type="submit" look="primary" busy={isPending}>{t('common:save')}</Button>
      </DialogActions>
    </form>
  );
}
