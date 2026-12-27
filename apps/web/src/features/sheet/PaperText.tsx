import { zNote } from '@life/contract';
import clsx from 'clsx';
import { useId } from 'react';
import { useText } from '@/i18n';
import { Button } from '@/ui/Button';
import { useSavedText } from '@/ui/useSavedText';

interface PaperTextProps {
  label: string;
  /** Read out instead of `label`, where the same one is there for every day. */
  name?: string;
  stored: string | null;
  /** Null when it was emptied. */
  send: (text: string | null) => Promise<unknown>;
  rows?: number;
  className?: string;
}

/** Lines to write on. They grow with the text, and it saves on its own. */
export function PaperText({ label, name = label, stored, send, rows = 3, className }: PaperTextProps) {
  const { t } = useText('sheet');
  const id = useId();
  const field = useSavedText({
    stored: stored ?? '',
    isValid: (text) => zNote.safeParse(text).success,
    send: (text) => send(text || null),
    wrong: t('tooLong'),
    lost: t('lost', { name }),
  });
  return (
    <div className={clsx('px-3 sm:px-4', className)}>
      <div className="flex min-h-6 items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-soft">{name === label ? label : <><span className="sr-only">{name}</span><span aria-hidden>{label}</span></>}</label>
        <p role="status" className="text-sm text-soft">{field.saved && t('saved')}{field.error && t('notSaved')}</p>
      </div>
      <textarea
        id={id}
        dir="auto"
        rows={rows}
        placeholder=" "
        value={field.value}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={field.error ? `${id}-error` : undefined}
        onChange={(event) => field.change(event.target.value)}
        onBlur={field.commit}
        className="block field-sizing-content w-full resize-none rounded-[2px] bg-[repeating-linear-gradient(transparent_0_calc(2rem-1px),var(--line)_calc(2rem-1px)_2rem)] bg-local font-hand text-base leading-8 text-ink"
        style={{ minHeight: `${rows * 2}rem` }}
      />
      {field.error && <p id={`${id}-error`} className="pt-1 text-sm font-medium">{field.error}</p>}
      {field.retry && <Button size="sm" className="mt-2" onClick={field.retry}>{t('common:retry')}</Button>}
    </div>
  );
}
