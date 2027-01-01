import {
  type Announcements, DndContext, type DragEndEvent, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import { addDays, dateRange, type LocalDate, type Week } from '@life/contract';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useToday } from '@/app/session';
import { useFocusOnTask } from '@/features/today/useFocusOnTask';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { durationText } from '@/ui/durationText';
import { ErrorNote } from '@/ui/ErrorNote';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet } from '@/ui/Sheet';
import { DayColumn } from './DayColumn';
import { dayByDay, dayUnder } from './dragging';
import { Unplanned } from './Unplanned';
import { usePlanner } from './usePlanner';
import { useReturnDays } from './useReturnDays';

/** From this width (Tailwind's `lg`) the days stand beside each other. */
const COLUMNS_FROM = 1024;

/** The seven days from `start`, and beside them the tasks that have no day yet. */
export function WeekBoard({ start }: { start: LocalDate }) {
  const { t, locale } = useText('week');
  const today = useToday();
  const dayName = useDayName();
  const { move } = useTaskActions();
  const focusOnTask = useFocusOnTask();

  const query = useApi('week', { params: { date: start } });
  // While another week loads its own empty days are shown, not the tasks of the week before under wrong dates.
  const week = query.data?.start === start ? query.data : undefined;

  // In the address, so that it is still chosen after a look at one of its tasks.
  const [search, setSearch] = useSearchParams();
  const from = search.get('from');
  const projects = useApi('listProjects', { query: { status: 'active' } });
  const chosen = projects.data?.find(({ id }) => id === from) ?? projects.data?.find(({ isInbox }) => isInbox);
  const loose = useApi(
    'listTasks',
    { query: { projectId: chosen?.id, state: 'open', scheduled: 'false' } },
    { enabled: chosen !== undefined },
  );
  const looseTasks = loose.isPlaceholderData ? undefined : loose.data;
  const planner = usePlanner(week, looseTasks, chosen?.id);

  const [draggedId, setDraggedId] = useState<string>();
  const taskOf = (id: string | number | undefined) => planner.tasks.find((task) => task.id === id);
  const dragged = taskOf(draggedId);
  const returnDays = useReturnDays(dragged);

  const days = dateRange(start, addDays(start, 6));
  useTodayInView(start, focusOnTask.ref, week !== undefined);

  const coordinateGetter = useMemo(() => dayByDay(locale === 'ar'), [locale]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short press first, so that a finger can still scroll the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  const title = (id: string | number) => taskOf(id)?.title ?? '';
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('drag.picked', { title: title(active.id) }),
    onDragOver: ({ active, over }) =>
      over ? t('drag.over', { title: title(active.id), day: dayName(String(over.id)) }) : t('drag.nowhere', { title: title(active.id) }),
    onDragEnd: ({ active, over }) =>
      over ? t('drag.dropped', { title: title(active.id), day: dayName(String(over.id)) }) : t('drag.cancelled', { title: title(active.id) }),
    onDragCancel: ({ active }) => t('drag.cancelled', { title: title(active.id) }),
  };

  function drop({ active, over }: DragEndEvent) {
    setDraggedId(undefined);
    const task = taskOf(active.id);
    if (task && over) void move([task], String(over.id));
  }

  const looseFailure = projects.error ?? loose.error;
  const looseNotice = looseFailure ? (
    <ErrorNote
      failure={looseFailure}
      onRetry={() => void (projects.error ? projects : loose).refetch()}
      busy={projects.isFetching || loose.isFetching}
    />
  ) : looseTasks ? undefined : <Placeholder />;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dayUnder}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('drag.how') } }}
      onDragStart={({ active }) => setDraggedId(String(active.id))}
      onDragEnd={drop}
      onDragCancel={() => setDraggedId(undefined)}
    >
      <div {...focusOnTask} className="outline-none">
        <Sheet>
          {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
          <div className="min-h-11 px-3 py-2.5 text-sm text-soft">{week && <Totals week={week} over={week.end < today} />}</div>
          <div className="[--row-inset:1px] xl:grid xl:grid-cols-[minmax(0,1fr)_16rem]">
            <div
              role="group"
              aria-label={t('days')}
              aria-busy={!week && query.isFetching}
              className="grid grid-cols-1 divide-y divide-line lg:grid-cols-7 lg:grid-rows-[auto_1fr] lg:divide-x lg:divide-y-0"
            >
              {days.map((date, index) => (
                <DayColumn
                  key={date}
                  date={date}
                  summary={week?.days[index]}
                  tasks={planner.on(date)}
                  takesDrop={dragged && (date >= today || returnDays.includes(date))}
                />
              ))}
            </div>
            <Unplanned
              projects={projects.data ?? []}
              chosen={chosen}
              startsOpen={from !== null}
              onChoose={(id) => setSearch({ from: id }, { replace: true, preventScrollReset: true })}
              tasks={planner.unplanned}
              days={days.filter((date) => date >= today)}
              notice={looseNotice}
            />
          </div>
        </Sheet>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged && <div dir="auto" className="cursor-grabbing border-2 border-ink bg-sheet px-3 py-2 [overflow-wrap:anywhere]">{dragged.title}</div>}
      </DragOverlay>
    </DndContext>
  );
}

function Totals({ week: { totals }, over }: { week: Week; over: boolean }) {
  const { t, locale } = useText('week');
  return (
    <p>
      {t('total', { count: totals.planned, done: totals.done })}
      {totals.trackedSeconds > 0 && ` ${t('common:tracked', { time: durationText(totals.trackedSeconds, locale) })}.`}
      {totals.planned === 0 && !over && ` ${t('startPlanning')}`}
    </p>
  );
}

/** On a phone the days are under each other, and the passed ones would push today off the screen. */
export function useTodayInView(start: LocalDate, board: React.RefObject<HTMLElement | null>, loaded: boolean) {
  const today = useToday();
  useEffect(() => {
    // Already scrolled means the person came back to where they were.
    if (!loaded || today === start || innerWidth >= COLUMNS_FROM || scrollY > 0) return;
    board.current?.querySelector('[aria-current="date"]')?.scrollIntoView({ block: 'start' });
    // Not on `today`: the page must not jump at midnight.
  }, [start, loaded]);
}
