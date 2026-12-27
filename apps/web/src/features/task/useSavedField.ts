import { type RequestOf, type Task, zUpdateTask } from '@life/contract';
import { useText } from '@/i18n';
import { type SavedText, useSavedText } from '@/ui/useSavedText';
import { useChangeTask } from './useChangeTask';

interface SavedFieldOptions {
  task: Task;
  /** The saved value, as the control shows it. */
  stored: string;
  toChange: (text: string) => RequestOf<'updateTask'>['body'];
  /** What to say when the contract refuses the value. */
  wrong: string;
}

/** A field of a task that saves on its own. */
export function useSavedField({ task, stored, toChange, wrong }: SavedFieldOptions): SavedText {
  const { t } = useText('task');
  const { mutateAsync } = useChangeTask(task.id);
  return useSavedText({
    stored,
    isValid: (text) => zUpdateTask.safeParse(toChange(text)).success,
    send: (text) => mutateAsync({ params: { id: task.id }, body: toChange(text) }),
    wrong,
    lost: t('notSavedAfterLeaving', { title: task.title }),
  });
}

export type SavedField = SavedText;
