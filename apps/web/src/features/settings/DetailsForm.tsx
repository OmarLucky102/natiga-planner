import { addDays, zUpdateMe } from '@life/contract';
import i18next from 'i18next';
import { type FormEvent, useState } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { formatDay } from '@/lib/format';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { errorText } from '@/ui/errorText';
import { Field, Input, Select } from '@/ui/Field';
import { useToast } from '@/ui/Toasts';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';

const ZONES = Intl.supportedValuesOf('timeZone');
const A_SUNDAY = '2027-01-03';
/** As they come in an Arabic week. */
const WEEKDAYS = [6, 0, 1, 2, 3, 4, 5];
const DAY_LENGTHS = Array.from({ length: 14 }, (_, i) => (i + 1) * 60);

export function DetailsForm() {
  const { t, locale } = useText('account');
  const me = useMe();
  const toast = useToast();
  const { form, wrong, setWrong } = useWrongFields();
  const [written, setWritten] = useState(me.timeZone);
  const zone = [me.timeZone, ...ZONES].find((name) => name.toLowerCase() === written.trim().toLowerCase());

  const save = useAction('updateMe', {
    // The language may just have changed with it.
    onSuccess: (user) => toast({ text: i18next.t('account:settings.saved', { lng: user.locale }) }),
    onError: (failure) => setWrong(wrongFrom(failure)),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { weekStart, dayMinutes, ...fields } = Object.fromEntries(new FormData(event.currentTarget));
    const checked = zUpdateMe.safeParse({ ...fields, weekStart: Number(weekStart), dayMinutes: dayMinutes ? Number(dayMinutes) : null, timeZone: zone ?? '' });
    setWrong(checked.success ? [] : wrongIn(checked.error));
    if (checked.success) save.mutate({ body: checked.data });
  }
  const error = (name: string) => (wrong.includes(name) ? t(`wrong.${name}`) : undefined);
  const moving = zone !== undefined && zone !== me.timeZone;

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4 px-3 pt-2 pb-4 sm:px-4">
      <Field label={t('displayName')} error={error('displayName')}>
        <Input name="displayName" autoComplete="name" defaultValue={me.displayName} />
      </Field>
      <Field label={t('settings.language')}>
        <Select name="locale" defaultValue={me.locale}>
          <option value="ar" lang="ar">{t('settings.ar')}</option>
          <option value="en" lang="en">{t('settings.en')}</option>
        </Select>
      </Field>
      <Field
        label={t('timeZone')}
        hint={moving ? <strong className="font-medium text-ink">{t('settings.timeZoneNote')}</strong> : t('settings.timeZoneHint')}
        error={error('timeZone')}
      >
        <Input
          dir="ltr"
          list="time-zones"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={written}
          onChange={({ target }) => setWritten(target.value)}
          // The list only offers what matches the text, so the next letter should replace all of it.
          onFocus={({ target }) => target.select()}
        />
      </Field>
      <datalist id="time-zones">{ZONES.map((name) => <option key={name} value={name} />)}</datalist>
      <Field label={t('settings.weekStart')}>
        <Select name="weekStart" defaultValue={me.weekStart}>
          {WEEKDAYS.map((day) => <option key={day} value={day}>{formatDay(addDays(A_SUNDAY, day), locale, { weekday: 'long' })}</option>)}
        </Select>
      </Field>
      <Field label={t('settings.dayMinutes')} hint={t('settings.dayMinutesHint')}>
        <Select name="dayMinutes" defaultValue={me.dayMinutes ?? ''}>
          <option value="">{t('settings.dayMinutesNone')}</option>
          {[...new Set([...DAY_LENGTHS, ...(me.dayMinutes ? [me.dayMinutes] : [])])].sort((a, b) => a - b).map((minutes) => (
            <option key={minutes} value={minutes}>{durationText(minutes * 60, locale)}</option>
          ))}
        </Select>
      </Field>
      {save.error && wrong.length === 0 && <p role="alert" className="font-medium">{errorText(save.error)}</p>}
      <Button type="submit" look="primary" busy={save.isPending} className="justify-self-start">{t('common:save')}</Button>
    </form>
  );
}
