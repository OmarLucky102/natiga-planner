import type { Task } from '@life/contract';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { deleteText } from '@/tasks/deleteText';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';

/** Deletes the task and goes back to where the person came from. `onDeleted` comes just before leaving. */
export function DeletePart({ task, onDeleted }: { task: Task; onDeleted: () => void }) {
  const { t } = useText('task');
  const toast = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);

  const removing = useAction('deleteTask', {
    onSuccess: () => {
      onDeleted();
      setAsking(false);
      // The router numbers its history entries. Zero, or none, is where the app was opened.
      if (window.history.state?.idx > 0) void navigate(-1);
      else void navigate('/', { replace: true });
    },
    onError: (failure) => toast({ text: errorText(failure) }),
  });

  return (
    <div className="px-3 py-3 sm:px-4">
      <Button icon={Trash2} onClick={() => setAsking(true)}>{t('delete')}</Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('common:deleteTaskTitle', { title: task.title })}
        text={deleteText(t, task)}
        confirmLabel={t('common:delete')}
        onConfirm={() => removing.mutate({ params: { id: task.id } })}
        busy={removing.isPending}
      />
    </div>
  );
}
