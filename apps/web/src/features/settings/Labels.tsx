import type { Label } from '@life/contract';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useText } from '@/i18n';
import { KindChip, LabelLink } from '@/labels/LabelChip';
import { LabelDialog } from '@/labels/LabelDialog';
import { useAction, useApi } from '@/lib/data';
import { smoothList } from '@/lib/motion';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { errorText } from '@/ui/errorText';
import { IconButton } from '@/ui/IconButton';
import { SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';

export function Labels() {
  const { t } = useText('labels');
  const toast = useToast();
  const query = useApi('listLabels');
  const addButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Label | 'new'>();
  const [deleting, setDeleting] = useState<Label>();
  const remove = useAction('deleteLabel', {
    onSuccess: () => setDeleting(undefined),
    onError: (failure) => {
      toast({ text: errorText(failure) });
      setDeleting(undefined);
    },
  });

  return (
    <SheetPart title={t('title')} aside={<Button ref={addButton} size="sm" icon={Plus} onClick={() => setEditing('new')}>{t('create')}</Button>}>
      <div className="grid gap-2 px-3 pt-1 pb-3 text-sm text-soft sm:px-4">
        <p>{t('automatic')}</p>
        <p className="flex flex-wrap gap-2"><KindChip kind="task" /><KindChip kind="project" /><KindChip kind="course" /></p>
        <p>{t('yours')}{query.data?.length === 0 && ` ${t('none')}`}</p>
      </div>
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      <ul ref={smoothList} aria-label={t('title')} className="divide-y divide-dashed divide-line border-t border-line empty:hidden">
        {query.data?.map((label) => (
          <li key={label.id} className="flex items-center justify-between gap-2 py-1 ps-3 pe-1 sm:ps-4">
            <LabelLink label={label} />
            <div className="flex">
              <IconButton icon={Pencil} label={t('editOne', { name: label.name })} onClick={() => setEditing(label)} />
              <IconButton icon={Trash2} label={t('deleteOne', { name: label.name })} onClick={() => setDeleting(label)} />
            </div>
          </li>
        ))}
      </ul>
      {editing && <LabelDialog label={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={() => setDeleting(undefined)}
          title={t('deleteTitle', { name: deleting.name })}
          text={t('deleteText')}
          confirmLabel={t('common:delete')}
          onConfirm={() => remove.mutate({ params: { id: deleting.id } })}
          busy={remove.isPending}
          returnFocus={addButton}
        />
      )}
    </SheetPart>
  );
}
