import type { LocalDate, Task } from '@life/contract';
import { useRef, useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { play } from '@/lib/sounds';
import { useDayName } from '@/tasks/useDayName';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';

/** A copy that was put down on a day and is not among the loaded tasks yet. */
export interface Landing {
  key: number;
  task: Task;
  date: LocalDate;
}

/** Copies tasks to other days. The one copied is never moved or changed. */
export function useCopies() {
  const { t } = useText('sheet');
  const toast = useToast();
  const dayName = useDayName();
  const [landing, setLanding] = useState<Landing[]>([]);
  const count = useRef(0);
  const onError = (failure: unknown) => toast({ text: errorText(failure) });
  const removing = useAction('deleteTask', { onError });
  const copying = useAction('copyTask', { scope: { id: 'copies' }, onError });

  async function copy(task: Task, date: LocalDate) {
    const key = ++count.current;
    setLanding((all) => [...all, { key, task, date }]);
    play('stick');
    try {
      const { id } = await copying.mutateAsync({ params: { id: task.id }, body: { toDate: date } });
      toast({
        text: t('drag.copied', { title: task.title, day: dayName(date) }),
        action: { label: t('common:undo'), run: () => removing.mutate({ params: { id } }) },
      });
    } catch {
      // Said by `onError`.
    }
    setLanding((all) => all.filter((each) => each.key !== key));
  }

  return { landing, copy };
}
