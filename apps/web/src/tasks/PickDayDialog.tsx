import type { LocalDate } from '@life/contract';
import { type FormEvent, type RefObject, useState } from 'react';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { Field, Input } from '@/ui/Field';

interface PickDayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The day it starts on; today when there is none or it has passed. */
  day: LocalDate | null;
  /** Called with today or a later day, after which the dialog closes. */
  onPick: (day: LocalDate) => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

export function PickDayDialog({ day, onPick, ...dialog }: PickDayDialogProps) {
  const { t } = useText();
  return (
    <Dialog {...dialog} title={t('pickDay')}>
      <PickDayForm
        day={day}
        onCancel={() => dialog.onOpenChange(false)}
        onPick={(picked) => {
          dialog.onOpenChange(false);
          onPick(picked);
        }}
      />
    </Dialog>
  );
}

function PickDayForm({ day, onPick, onCancel }: { day: LocalDate | null; onPick: (day: LocalDate) => void; onCancel: () => void }) {
  const { t } = useText();
  const today = useToday();
  const [value, setValue] = useState(day && day > today ? day : today);
  const [wrong, setWrong] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    // The dialog can sit inside a form of the page through React's tree.
    event.stopPropagation();
    if (value >= today) onPick(value);
    else setWrong(true);
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field label={t('day')} hint={t('pickDayHint')} error={wrong ? t('pickDayWrong') : undefined}>
        <Input type="date" min={today} value={value} onChange={(event) => setValue(event.target.value)} />
      </Field>
      <DialogActions>
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button type="submit" look="primary">{t('pickDay')}</Button>
      </DialogActions>
    </form>
  );
}
