import {
  type Announcements, closestCenter, DndContext, type DragEndEvent, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Task } from '@life/contract';
import { useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { letRest, smoothList } from '@/lib/motion';
import { DragRow } from '@/tasks/DragRow';
import { TaskRow } from '@/tasks/TaskRow';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';

interface OrderedTasksProps {
  /** Open tasks planned for today, which can be put in another order. */
  tasks: Task[];
  /** Under them, in their place. */
  others: Task[];
  /** Planned for today too, but shown elsewhere: stays before the rest. */
  first?: Task;
  label: string;
}

/** Today's tasks. Dragging a row up or down keeps it there. */
export function OrderedTasks({ tasks, others, first, label }: OrderedTasksProps) {
  const { t } = useText('today');
  const toast = useToast();
  /** The order just made, until the server has it. */
  const [made, setMade] = useState<string[]>();
  const ordering = useAction('orderTasks', { onError: (failure) => toast({ text: errorText(failure) }) });
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short press first, so that a finger can still scroll the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const placeOf = (task: Task) => made?.indexOf(task.id) ?? -1;
  const shown = made ? [...tasks].sort((a, b) => placeOf(a) - placeOf(b)) : tasks;
  const ids = shown.map((task) => task.id);

  async function drop({ active, over }: DragEndEvent) {
    const [from, to] = [ids.indexOf(String(active.id)), ids.indexOf(String(over?.id))];
    if (from < 0 || to < 0 || from === to) return;
    letRest();
    const next = arrayMove(ids, from, to);
    setMade(next);
    await ordering.mutateAsync({ body: { taskIds: [...(first ? [first.id] : []), ...next] } }).catch(() => undefined);
    // Unless it was changed again in the meantime.
    setMade((now) => (now === next ? undefined : now));
  }

  const title = (id: string | number) => tasks.find((task) => task.id === id)?.title ?? '';
  const place = (id: string | number) => ({ place: ids.indexOf(String(id)) + 1, count: ids.length });
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('week:drag.picked', { title: title(active.id) }),
    onDragOver: ({ active, over }) => (over ? t('order.over', { title: title(active.id), ...place(over.id) }) : undefined),
    onDragEnd: ({ active, over }) => (over ? t('order.dropped', { title: title(active.id), ...place(over.id) }) : t('week:drag.cancelled', { title: title(active.id) })),
    onDragCancel: ({ active }) => t('week:drag.cancelled', { title: title(active.id) }),
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('order.how') } }}
      onDragEnd={(event) => void drop(event)}
    >
      <ul ref={smoothList} aria-label={label} className="divide-y divide-dashed divide-line">
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {shown.map((task) => <SortableRow key={task.id} task={task} />)}
        </SortableContext>
        {others.map((task) => <li key={task.id}><TaskRow task={task} /></li>)}
      </ul>
    </DndContext>
  );
}

function SortableRow({ task }: { task: Task }) {
  const { t } = useText('today');
  const drag = useSortable({ id: task.id, attributes: { roleDescription: t('week:drag.kind') } });
  const { transform, transition, isDragging } = drag;
  return (
    <DragRow
      drag={drag}
      handle={t('order.handle', { title: task.title })}
      // Only up and down.
      style={{ transform: transform ? `translateY(${transform.y}px)` : undefined, transition }}
      className={isDragging ? 'z-20 bg-sheet outline-2 -outline-offset-2 outline-ink' : undefined}
    >
      <TaskRow task={task} />
    </DragRow>
  );
}
