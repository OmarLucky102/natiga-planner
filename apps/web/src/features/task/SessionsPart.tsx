import { localDate, type LocalDate, type TaskDetail, type TimeEntry } from '@life/contract';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { formatClock } from '@/lib/format';
import { smoothList } from '@/lib/motion';
import { useDayName } from '@/tasks/useDayName';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { durationText } from '@/ui/durationText';
import { EmptyNote } from '@/ui/EmptyNote';
import { errorText } from '@/ui/errorText';
import { IconButton } from '@/ui/IconButton';
import { SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';
import { SessionForm } from './SessionForm';

type Asking = { what: 'add' } | { what: 'edit' | 'delete'; entry: TimeEntry };

/** When the task was worked on, by the day each session began. */
export function SessionsPart({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const { timeZone } = useMe();
  const dayName = useDayName();
  const toast = useToast();
  const add = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<Asking>();
  const close = () => setAsking(undefined);
  const removing = useAction('deleteEntry', { onSuccess: close, onError: (failure) => toast({ text: errorText(failure) }) });

  // A corrected session can move under another day, and its button, which had the focus, with it.
  const corrected = useRef<string>(undefined);
  if (asking) corrected.current = asking.what === 'edit' ? asking.entry.id : undefined;
  useEffect(() => {
    if (!asking && corrected.current && document.activeElement === document.body) document.getElementById(editButton(corrected.current))?.focus();
  }, [asking, task.entries]);

  const days = new Map<LocalDate, TimeEntry[]>();
  for (const entry of task.entries) {
    const day = localDate(Date.parse(entry.startedAt), timeZone);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }

  return (
    <SheetPart
      title={t('sessions')}
      aside={<Button ref={add} size="sm" icon={Plus} onClick={() => setAsking({ what: 'add' })}>{t('session.add')}</Button>}
    >
      {days.size === 0 && <EmptyNote>{t('noSessions')}</EmptyNote>}
      {[...days].map(([day, entries]) => (
        <div key={day} className="pt-2">
          <h3 className="px-3 text-sm text-soft sm:px-4">{dayName(day)}</h3>
          <ul ref={smoothList} aria-label={dayName(day)} className="divide-y divide-dashed divide-line">
            {entries.map((entry) => <SessionRow key={entry.id} entry={entry} day={day} onAsk={(what) => setAsking({ what, entry })} />)}
          </ul>
        </div>
      ))}

      {asking && asking.what !== 'delete' && (
        <Dialog open onOpenChange={close} title={t(asking.what === 'add' ? 'session.add' : 'session.editTitle')}>
          <SessionForm taskId={task.id} entry={asking.what === 'edit' ? asking.entry : undefined} onClose={close} />
        </Dialog>
      )}
      {asking?.what === 'delete' && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t('session.deleteTitle')}
          text={t('session.deleteText')}
          confirmLabel={t('common:delete')}
          onConfirm={() => removing.mutate({ params: { id: asking.entry.id } })}
          busy={removing.isPending}
          returnFocus={add}
        />
      )}
    </SheetPart>
  );
}

const editButton = (entryId: string) => `edit-${entryId}`;

function SessionRow({ entry, day, onAsk }: { entry: TimeEntry; day: LocalDate; onAsk: (what: 'edit' | 'delete') => void }) {
  const { t, locale } = useText('task');
  const { timeZone } = useMe();
  const dayName = useDayName();
  const { startedAt, endedAt } = entry;
  const start = formatClock(startedAt, locale, timeZone);
  const endDay = endedAt && localDate(Date.parse(endedAt), timeZone);
  const end = endedAt && `${endDay && endDay !== day ? `${dayName(endDay)} ` : ''}${formatClock(endedAt, locale, timeZone)}`;
  const time = end ? `${start} – ${end}` : start;

  return (
    <li className="flex items-center gap-1 py-1 ps-3 pe-1 sm:ps-4">
      <p className="flex min-w-0 flex-1 flex-wrap gap-x-4">
        {end ? <span className="tabular-nums"><bdi>{start}</bdi> – <bdi>{end}</bdi></span> : <span>{t('since', { time: start })}</span>}
        {endedAt && <span className="text-soft">{durationText((Date.parse(endedAt) - Date.parse(startedAt)) / 1000, locale)}</span>}
      </p>
      <IconButton id={editButton(entry.id)} icon={Pencil} label={t('session.edit', { time })} onClick={() => onAsk('edit')} />
      <IconButton icon={Trash2} label={t('session.delete', { time })} onClick={() => onAsk('delete')} />
    </li>
  );
}
