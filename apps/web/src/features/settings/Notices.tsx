import type { NoticeKind, NoticeSettings } from '@life/contract';
import { Bell, BellOff, Send } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useText } from '@/i18n';
import { ApiFailure, serverNow } from '@/lib/api';
import { useAction, useApi } from '@/lib/data';
import { canNotify, isIPhone, thisDevice, turnOff, turnOn } from '@/lib/notices';
import { Button } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { errorText } from '@/ui/errorText';
import { Field, Input } from '@/ui/Field';
import { Placeholder } from '@/ui/Placeholder';
import { SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';

const KINDS: NoticeKind[] = ['appointments', 'morning', 'timer', 'reminders'];
/** The server comes every quarter of an hour. Silent for this long, something is not set up. */
const SILENT_MS = 60 * 60_000;

export function Notices() {
  const { t } = useText('account');
  const query = useApi('noticeSettings');
  return (
    <SheetPart title={t('settings.notices')}>
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      {!query.data && !query.error && <Placeholder />}
      {query.data && <ThisDevice settings={query.data} />}
      {query.data && <About settings={query.data} />}
    </SheetPart>
  );
}

/** Turned on here, for the browser that shows this page. */
function ThisDevice({ settings }: { settings: NoticeSettings }) {
  const { t } = useText('account');
  const toast = useToast();
  const [device, setDevice] = useState<string>();
  const [blocked, setBlocked] = useState(() => canNotify() && Notification.permission === 'denied');
  const [busy, setBusy] = useState(false);
  const testing = useAction('testNotice', {
    onSuccess: () => toast({ text: t('settings.noticesTested') }),
    onError: (failure) => {
      toast({ text: errorText(failure) });
      void thisDevice().then(setDevice);
    },
  });
  useEffect(() => {
    void thisDevice().then(setDevice).catch(() => {});
  }, []);

  async function change(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
    } catch (failure) {
      toast({ text: failure instanceof ApiFailure ? errorText(failure) : t('settings.noticesFailed') });
    }
    setBlocked(Notification.permission === 'denied');
    setDevice(await thisDevice().catch(() => undefined));
    setBusy(false);
  }

  const silent = settings.checkedAt === null || serverNow() - Date.parse(settings.checkedAt) > SILENT_MS;
  const say = !canNotify() ? (isIPhone() ? 'noticesInstall' : 'noticesUnsupported') : blocked ? 'noticesBlocked' : device ? 'noticesActive' : 'noticesIntro';
  return (
    <div className="grid justify-items-start gap-3 px-3 pt-1 pb-4 sm:px-4">
      <p role="status" className={device ? 'font-medium' : 'text-sm text-soft'}>{t(`settings.${say}`)}</p>
      {device && silent && <p className="rounded-control bg-marker px-3 py-2 text-sm">{t('settings.noticesIdle')}</p>}
      {canNotify() && !blocked && (device ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={Send} busy={testing.isPending} onClick={() => testing.mutate({ body: { endpoint: device } })}>{t('settings.noticesTest')}</Button>
          <Button size="sm" icon={BellOff} busy={busy} onClick={() => void change(turnOff)}>{t('settings.noticesOff')}</Button>
        </div>
      ) : (
        <Button look="primary" icon={Bell} busy={busy} onClick={() => void change(() => turnOn(settings.publicKey))}>{t('settings.noticesOn')}</Button>
      ))}
    </div>
  );
}

/** Belongs to the account, so it counts for every device. Each choice is saved at once. */
function About({ settings }: { settings: NoticeSettings }) {
  const { t } = useText('account');
  const toast = useToast();
  const id = useId();
  const saving = useAction('saveNoticeSettings', { scope: { id: 'notices' }, onError: (failure) => toast({ text: errorText(failure) }) });
  // Shown before the server has answered.
  const shown = { ...settings, ...(saving.isPending ? saving.variables.body : undefined) };
  const [time, setTime] = useState<string>();
  return (
    <fieldset className="border-t border-dashed border-line px-3 pt-3 pb-4 sm:px-4">
      <legend className="sr-only">{t('settings.noticesAbout')}</legend>
      <p aria-hidden className="pb-1 text-sm font-semibold text-soft">{t('settings.noticesAbout')}</p>
      {KINDS.map((kind) => (
        <label key={kind} className="flex items-start gap-3 py-2">
          <input
            type="checkbox"
            checked={shown[kind]}
            onChange={({ target }) => saving.mutate({ body: { [kind]: target.checked } })}
            aria-describedby={`${id}-${kind}`}
            className="mt-0.5 size-5 shrink-0 accent-pen-fill"
          />
          <span>
            <span className="block font-medium">{t(`settings.notice.${kind}`)}</span>
            <span id={`${id}-${kind}`} className="block text-sm text-soft">{t(`settings.notice.${kind}Hint`)}</span>
          </span>
        </label>
      ))}
      {(shown.morning || shown.reminders) && (
        <Field label={t('settings.morningTime')} hint={t('settings.morningTimeHint')} className="max-w-56 pt-2">
          <Input
            type="time"
            value={time ?? shown.morningTime}
            onChange={({ target }) => setTime(target.value)}
            // Half a time is not one: it goes back to what was saved.
            onBlur={() => {
              if (time && time !== settings.morningTime) saving.mutate({ body: { morningTime: time } });
              setTime(undefined);
            }}
          />
        </Field>
      )}
    </fieldset>
  );
}
