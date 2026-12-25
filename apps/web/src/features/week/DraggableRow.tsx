import { useDraggable } from '@dnd-kit/core';
import type { Task } from '@life/contract';
import type { ReactNode } from 'react';
import { useText } from '@/i18n';
import { DragRow } from '@/tasks/DragRow';

/** A row that can be dragged to another day. Finished tasks stay where they are. */
export function DraggableRow({ task, children }: { task: Task; children: ReactNode }) {
  const { t } = useText('week');
  const fixed = task.status === 'done';
  const drag = useDraggable({ id: task.id, disabled: fixed, attributes: { roleDescription: t('drag.kind') } });
  return (
    <DragRow drag={drag} handle={t('drag.handle', { title: task.title })} fixed={fixed} className={drag.isDragging ? 'opacity-40' : undefined}>
      {children}
    </DragRow>
  );
}
