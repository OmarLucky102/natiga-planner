import type { MoneyCategory } from '@life/contract';
import { Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog } from '@/ui/Dialog';
import { errorText } from '@/ui/errorText';
import { Field, Input, Select } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { useToast } from '@/ui/Toasts';
import { amountInput, parseAmount } from './amounts';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/** The payday, and the categories with their limits. */
export function SetupDialog({ categories, onClose }: { categories: MoneyCategory[]; onClose: () => void }) {
  const { t } = useText('money');
  const me = useMe();
  const toast = useToast();
  const onError = (failure: unknown) => toast({ text: errorText(failure) });
  const saveDay = useAction('updateMe', { onError });
  return (
    <Dialog open onOpenChange={onClose} title={t('setup')}>
      <div className="grid gap-5">
        <Field label={t('payDay')} hint={t('payDayHint')}>
          <Select value={saveDay.variables?.body.payDay ?? me.payDay} onChange={(event) => saveDay.mutate({ body: { payDay: Number(event.target.value) } })}>
            {DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
          </Select>
        </Field>
        <section className="grid gap-3">
          <div>
            <h3 className="font-semibold">{t('categories')}</h3>
            <p className="text-sm text-soft">{t('categoriesHint')}</p>
          </div>
          {categories.map((category) => <CategoryRow key={category.id} category={category} />)}
          {/* A new key after each one, for an empty row. */}
          <div className="border-t border-line pt-3">
            <h4 className="pb-1 text-sm font-medium">{t('newCategory')}</h4>
            <CategoryRow key={categories.length} />
          </div>
        </section>
      </div>
    </Dialog>
  );
}

function CategoryRow({ category }: { category?: MoneyCategory }) {
  const { t } = useText('money');
  const [name, setName] = useState(category?.name ?? '');
  const [limit, setLimit] = useState(category?.monthlyLimit ? amountInput(category.monthlyLimit) : '');
  const [wrong, setWrong] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const onError = (failure: unknown) => setWrong(errorText(failure));
  const create = useAction('createMoneyCategory', { onError });
  const update = useAction('updateMoneyCategory', { onError });
  const remove = useAction('deleteMoneyCategory', { onError, onSuccess: () => setDeleting(false) });
  const changed = !category || name !== category.name || limit !== (category.monthlyLimit ? amountInput(category.monthlyLimit) : '');

  function submit(event: FormEvent) {
    event.preventDefault();
    const monthlyLimit = limit.trim() ? parseAmount(limit) : null;
    if (!name.trim()) return setWrong(t('wrongName'));
    if (monthlyLimit === undefined) return setWrong(t('wrongLimit'));
    setWrong(undefined);
    const body = { name: name.trim(), monthlyLimit };
    if (category) update.mutate({ params: { id: category.id }, body });
    else create.mutate({ body });
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="flex items-center gap-2">
        <Input aria-label={t('categoryName')} maxLength={60} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        <Input
          aria-label={t('limit')}
          title={t('limit')}
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          className="max-w-24"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
        />
        {category && !changed
          ? <IconButton icon={Trash2} label={t('removeCategory', { name: category.name })} onClick={() => setDeleting(true)} />
          : <Button type="submit" size="sm" busy={create.isPending || update.isPending}>{t(category ? 'common:save' : 'common:add')}</Button>}
      </div>
      {wrong && <p role="alert" className="pt-1 text-sm font-medium">{wrong}</p>}
      {category && deleting && (
        <ConfirmDialog
          open
          onOpenChange={setDeleting}
          title={t('removeCategoryTitle', { name: category.name })}
          text={t('removeCategoryText')}
          confirmLabel={t('common:delete')}
          busy={remove.isPending}
          onConfirm={() => remove.mutate({ params: { id: category.id } })}
        />
      )}
    </form>
  );
}
