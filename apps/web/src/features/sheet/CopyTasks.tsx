import { type Announcements, DndContext, type DragEndEvent, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { LocalDate, Task } from '@life/contract';
import { type ReactNode, useMemo, useState } from 'react';
import { dayByDay, dayUnder } from '@/features/week/dragging';
import { useText } from '@/i18n';
import { useDayName } from '@/tasks/useDayName';
import { Scrap } from './Scrap';

interface CopyTasksProps {
  tasks: Task[];
  /** The day a task stands on here, where dropping it does nothing. */
  dayOf: (task: Task) => LocalDate | undefined;
  onTear: () => void;
  onCopy: (task: Task, date: LocalDate) => void;
  children: ReactNode;
}

/** Lets a task be torn off its day and put down on another. What stays behind is untouched: it was a copy. */
export function CopyTasks({ tasks, dayOf, onTear, onCopy, children }: CopyTasksProps) {
  const { t, locale } = useText('sheet');
  const dayName = useDayName();
  const [heldId, setHeldId] = useState<string>();
  const taskOf = (id: string | number | undefined) => tasks.find((task) => task.id === id);
  const held = taskOf(heldId);

  const coordinateGetter = useMemo(() => dayByDay(locale === 'ar'), [locale]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short press first, so that a finger can still scroll the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  /** Where a drop would put a copy, if anywhere. */
  function target({ active, over }: Pick<DragEndEvent, 'active' | 'over'>) {
    const task = taskOf(active.id);
    const date = over ? String(over.id) : undefined;
    return task && date && dayOf(task) !== date ? { task, date } : undefined;
  }
  const say = (key: string, event: Pick<DragEndEvent, 'active' | 'over'>) =>
    t(`drag.${key}`, { title: taskOf(event.active.id)?.title ?? '', day: event.over ? dayName(String(event.over.id)) : '' });
  const announcements: Announcements = {
    onDragStart: ({ active }) => say('picked', { active, over: null }),
    onDragOver: (event) => say(target(event) ? 'over' : 'nowhere', event),
    onDragEnd: (event) => say(target(event) ? 'dropped' : 'cancelled', event),
    onDragCancel: (event) => say('cancelled', event),
  };

  function drop(event: DragEndEvent) {
    setHeldId(undefined);
    const to = target(event);
    if (to) onCopy(to.task, to.date);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dayUnder}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('drag.how') } }}
      onDragStart={({ active }) => {
        setHeldId(String(active.id));
        onTear();
      }}
      onDragEnd={drop}
      onDragCancel={() => setHeldId(undefined)}
    >
      {children}
      <DragOverlay dropAnimation={null}>{held && <Scrap task={held} />}</DragOverlay>
    </DndContext>
  );
}
