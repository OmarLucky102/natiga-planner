import { useDroppable } from '@dnd-kit/core';
import type { DaySummary, ExpectedTask, LocalDate, Task, Week } from '@life/contract';
import clsx from 'clsx';
import { Plus, Repeat } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';
import { smoothList } from '@/lib/motion';
import { AddTaskLine } from '@/tasks/AddTaskLine';
import { DayLoad } from '@/tasks/DayLoad';
import { PriorityMark } from '@/tasks/PriorityMark';
import { TaskRow } from '@/tasks/TaskRow';
import { useDayName } from '@/tasks/useDayName';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { ProjectMark } from '@/ui/ProjectMark';
import { DraggableRow } from './DraggableRow';

interface DayColumnProps {
  date: LocalDate;
  /** Missing while the week is loading. */
  summary?: Week['days'][number];
  tasks: Task[];
  /** Whether the task being dragged can be dropped here. Undefined while nothing is dragged. */
  takesDrop?: boolean;
}

export function DayColumn({ date, summary, tasks, takesDrop }: DayColumnProps) {
  const { t, locale } = useText('week');
  const dayName = useDayName();
  const today = useToday();
  const heading = useId();
  const { setNodeRef, isOver } = useDroppable({ id: date, disabled: takesDrop === false });
  const isToday = date === today;
  const expected = summary?.expected ?? [];

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={heading}
      aria-current={isToday ? 'date' : undefined}
      className={clsx(
        'relative flex min-w-0 scroll-mt-4 flex-col transition-colors lg:row-span-2 lg:grid lg:min-h-96 lg:grid-rows-subgrid',
        isToday && '[&>div:first-child]:bg-marker',
        takesDrop === false && 'opacity-50',
        isOver && 'bg-sunk outline-2 -outline-offset-2 outline-pen',
      )}
    >
      <div className="border-b border-line px-3 py-2">
        <h2 id={heading} className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{formatDay(date, locale, { weekday: 'long' })}</span>
          <span className="text-sm">{formatDay(date, locale, { day: 'numeric', month: 'long' })}</span>
          {isToday && <span className="text-sm font-semibold">{t('common:today')}</span>}
        </h2>
        <div className="flex min-h-5 flex-wrap gap-x-3 text-sm text-soft">
          {summary && <Counts summary={summary} />}
        </div>
        {date >= today && (
          <DayLoad
            tasks={[...tasks.filter((task) => task.status !== 'done'), ...expected]}
            workedSeconds={isToday ? summary?.trackedSeconds : 0}
            className="flex flex-wrap gap-x-3 text-sm text-soft"
          />
        )}
      </div>
      {/* The heads of the seven days are equally high, so that all lists begin on one line. */}
      <div className="min-w-0">
        {tasks.length > 0 && (
          <ul ref={smoothList} aria-label={t('tasksOf', { day: dayName(date) })} className="divide-y divide-dashed divide-line border-b border-line">
            {tasks.map((task) => <DraggableRow key={task.id} task={task}><TaskRow task={task} /></DraggableRow>)}
          </ul>
        )}
        {expected.length > 0 && <Expected tasks={expected} label={t('expectedOn', { day: dayName(date) })} />}
        <AddToDay date={date} />
      </div>
    </section>
  );
}

/** Repeating tasks that will be here once the one before is finished. Nothing can be done with them yet. */
function Expected({ tasks, label }: { tasks: ExpectedTask[]; label: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-dashed divide-line border-b border-line text-sm text-soft">
      {tasks.map(({ id, title, project, priority }) => (
        <li key={id} className="flex items-start gap-2 px-3 py-2">
          <Repeat aria-hidden className="mt-1 size-4 shrink-0" />
          <div className="min-w-0">
            <Link to={`/tasks/${id}`} className="block underline-offset-4 [overflow-wrap:anywhere] hover:underline"><bdi>{title}</bdi></Link>
            {priority !== 'normal' && <PriorityMark priority={priority} />}
            <ProjectMark project={project} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Counts({ summary }: { summary: DaySummary }) {
  const { t, locale } = useText('week');
  const { plannedCount, doneCount, trackedSeconds, state } = summary;
  return (
    <>
      {plannedCount > 0 && <span>{t('planned', { count: plannedCount })}</span>}
      {doneCount > 0 && <span className="text-green">{t('finished', { count: doneCount })}</span>}
      {trackedSeconds > 0 && <span>{t('common:tracked', { time: durationText(trackedSeconds, locale) })}</span>}
      {state === 'missed' && <span className="text-red">{t('missed')}</span>}
    </>
  );
}

/** Seven open add lines would drown the tasks, so each day's line opens when it is asked for. */
function AddToDay({ date }: { date: LocalDate }) {
  const { t } = useText('week');
  const today = useToday();
  const dayName = useDayName();
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) line.current?.querySelector('input')?.focus();
  }, [open]);

  // At midnight an open line stays, with what is being written in it, and adds to the new day.
  if (date < today && !open) return null;
  return (
    // The plus lies under the words above it.
    <div className="-ms-px py-1 pe-1">
      <Button
        ref={button}
        size="sm"
        icon={Plus}
        aria-expanded={open}
        aria-label={t('addTaskTo', { day: dayName(date) })}
        onClick={() => setOpen(!open)}
        className="border-transparent text-soft"
      >
        {t('addTask')}
      </Button>
      {open && (
        <div
          ref={line}
          className="ms-px -me-1 animate-unfold"
          onKeyDown={(event) => {
            // The menus and the dialog of the line close themselves with the same key.
            if (event.key !== 'Escape' || !(event.target instanceof HTMLInputElement)) return;
            if (!event.currentTarget.contains(event.target)) return;
            setOpen(false);
            button.current?.focus();
          }}
        >
          <AddTaskLine day={date < today ? today : date} />
        </div>
      )}
    </div>
  );
}
