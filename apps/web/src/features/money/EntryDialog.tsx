import type { LocalDate, MoneyCategory, MoneyEntry } from '@life/contract';
import { Trash2 } from 'lucide-react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';
import { EntryForm } from './EntryForm';

interface EntryDialogProps {
  start: Partial<MoneyEntry> & { date: LocalDate };
  categories: MoneyCategory[];
  onClose: () => void;
}

/** Corrects or deletes what was written down, or adds something already filled in. */
export function EntryDialog({ start, categories, onClose }: EntryDialogProps) {
  const { t } = useText('money');
  const toast = useToast();
  const remove = useAction('deleteMoneyEntry', { onSuccess: onClose, onError: (failure) => toast({ text: errorText(failure) }) });
  const { id } = start;
  return (
    <Dialog open onOpenChange={onClose} title={t(id ? 'editTitle' : 'addTitle')}>
      <EntryForm start={start} categories={categories} onSaved={onClose}>
        {id && <Button icon={Trash2} busy={remove.isPending} onClick={() => remove.mutate({ params: { id } })}>{t('common:delete')}</Button>}
      </EntryForm>
    </Dialog>
  );
}
