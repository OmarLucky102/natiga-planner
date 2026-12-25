import { type LocalDate, type MoneyCategory, type MoneyEntry, type MoneyKind, zLocalDate } from '@life/contract';
import clsx from 'clsx';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { Field, Input, Select } from '@/ui/Field';
import { useToast } from '@/ui/Toasts';
import { amountInput, parseAmount } from './amounts';

const KINDS = ['expense', 'saving', 'investment', 'salary', 'income'] as const satisfies MoneyKind[];
const canTakeBack = (kind: MoneyKind) => kind === 'saving' || kind === 'investment';

interface EntryFormProps {
  categories: MoneyCategory[];
  /** What to start from. With an `id`, that one is corrected. */
  start: Partial<MoneyEntry> & { date: LocalDate };
  onSaved?: () => void;
  /** Beside the main button. */
  children?: ReactNode;
}

/** One form for everything that moves money. After adding, it is ready for the next one of the same kind. */
export function EntryForm({ categories, start, onSaved, children }: EntryFormProps) {
  const { t } = useText('money');
  const toast = useToast();
  const amountField = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<MoneyKind>(start.kind ?? 'expense');
  const [amount, setAmount] = useState(start.amount ? amountInput(start.amount) : '');
  const [takenBack, setTakenBack] = useState((start.amount ?? 0) < 0);
  const [categoryId, setCategoryId] = useState(start.categoryId ?? '');
  const [note, setNote] = useState(start.note ?? '');
  const [date, setDate] = useState(start.date);
  const [wrong, setWrong] = useState<{ amount?: boolean; date?: boolean }>({});

  const create = useAction('createMoneyEntry');
  const update = useAction('updateMoneyEntry');
  const save = start.id ? update : create;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    const parsed = parseAmount(amount);
    const goodDate = zLocalDate.safeParse(date).success;
    setWrong({ amount: parsed === undefined, date: !goodDate });
    if (parsed === undefined) amountField.current?.focus();
    if (parsed === undefined || !goodDate) return;
    const body = {
      kind,
      amount: takenBack && canTakeBack(kind) ? -parsed : parsed,
      date,
      note: note.trim() || null,
      categoryId: kind === 'expense' && categoryId ? categoryId : null,
    };
    try {
      if (start.id) await update.mutateAsync({ params: { id: start.id }, body });
      else await create.mutateAsync({ body });
    } catch {
      return; // Said under the form.
    }
    if (!onSaved) {
      setAmount('');
      setNote('');
      setTakenBack(false);
      toast({ text: t('added') });
      amountField.current?.focus();
    }
    onSaved?.();
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
      <div role="group" aria-label={t('kind')} className="flex flex-wrap gap-2">
        {KINDS.map((each) => (
          <Button key={each} size="sm" look={each === kind ? 'primary' : 'quiet'} aria-pressed={each === kind} onClick={() => setKind(each)}>
            {t(`kinds.${each}`)}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label={t('howMuch')} error={wrong.amount ? t('wrongAmount') : undefined}>
          <Input ref={amountField} dir="ltr" inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>
        <Field label={t('date')} error={wrong.date ? t('wrongDate') : undefined}>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        {kind === 'expense' && (
          <Field label={t('category')}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">{t('noCategory')}</option>
              {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={t('note')} className={clsx(kind !== 'expense' && 'col-span-2')}>
          <Input maxLength={200} autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </div>
      {canTakeBack(kind) && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-0">
          <input type="checkbox" checked={takenBack} onChange={(event) => setTakenBack(event.target.checked)} className="size-4 accent-pen" />
          {t('takenBack')}
        </label>
      )}
      {save.error && <p role="alert" className="font-medium">{errorText(save.error)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" look="primary" busy={save.isPending}>{t(start.id ? 'common:save' : 'common:add')}</Button>
        {children}
      </div>
    </form>
  );
}
