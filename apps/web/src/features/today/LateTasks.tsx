import type { Task } from '@life/contract';
import { useState } from 'react';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { TaskList } from '@/tasks/TaskList';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { SheetPart } from '@/ui/Sheet';

export function LateTasks({ tasks }: { tasks: Task[] }) {
  const { t } = useText('today');
  const today = useToday();
  const { move } = useTaskActions();
  const [moving, setMoving] = useState(false);

  async function moveAll() {
    setMoving(true);
    await move(tasks, today);
    setMoving(false);
  }

  return (
    <SheetPart title={t('late')} aside={<Button size="sm" busy={moving} onClick={() => void moveAll()}>{t('moveAll')}</Button>}>
      <TaskList tasks={tasks} label={t('late')} />
    </SheetPart>
  );
}
