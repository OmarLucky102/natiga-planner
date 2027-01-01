import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ExpectedTask, LocalDate, Task, WeekSheet } from '@life/contract';
import clsx from 'clsx';
import { Folder, Repeat } from 'lucide-react';
import { Children, type FormEvent, type ReactNode, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { formatDay, formatTime } from '@/lib/format';
import { smoothList } from '@/lib/motion';
import { CheckMark } from '@/tasks/CheckMark';
import { DragRow } from '@/tasks/DragRow';
import { type ProjectChoice, ProjectMenu } from '@/tasks/ProjectMenu';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { errorText } from '@/ui/errorText';
import { IconButton } from '@/ui/IconButton';
import { AreaSquare, ProjectMark } from '@/ui/ProjectMark';
import { PaperText } from './PaperText';
import { ScoreMark } from './ScoreMark';
import { isGraded } from './scores';
import { TornPaper, tornShape } from './Scrap';
import type { Landing } from './useCopies';
import { Water } from './Water';

interface DayCardProps {
  date: LocalDate;
  page?: WeekSheet['days'][number];
  tasks: Task[];
  expected: ExpectedTask[];
  /** Copies that were just put down here. */
  landing: Landing[];
}

/** One day of the paper: what must be done, the appointments, a few free lines and the water. */
export function DayCard({ date, page, tasks, expected, landing }: DayCardProps) {
  const { t, locale } = useText('sheet');
  const today = useToday();
  const dayName = useDayName();
  const heading = useId();
  const isToday = date === today;
  const { setNodeRef, isOver, active } = useDroppable({ id: date, disabled: date < today });
  const landed = (timed: boolean) => landing.filter(({ task }) => (task.plannedTime !== null) === timed).map(({ key, task }) => <LandedLine key={key} task={task} />);
  const { mutateAsync } = useAction('saveDayPage', { scope: { id: `note ${date}` } });
  const appointments = tasks.filter((task) => task.plannedTime !== null).sort((a, b) => (a.plannedTime ?? '').localeCompare(b.plannedTime ?? ''));
  const score = page?.score;

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={heading}
      aria-current={isToday ? 'date' : undefined}
      className={clsx(
        'flex scroll-mt-4 flex-col transition-[opacity,background-color]',
        active && date < today && 'opacity-50',
        isOver && !tasks.some(({ id }) => id === active?.id) && 'bg-sunk outline-2 -outline-offset-2 outline-pen outline-dashed',
      )}
    >
      <div className={clsx('flex min-h-14 flex-wrap content-center items-center sm:min-h-20 justify-between gap-x-2 border-b border-line px-3 py-1.5 sm:px-4', isToday ? 'bg-marker' : 'bg-sunk')}>
        <h2 id={heading} className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-bold">{formatDay(date, locale, { weekday: 'long' })}</span>
          <span className="text-sm">{formatDay(date, locale, { day: 'numeric', month: 'numeric' })}</span>
          {isToday && <span className="text-sm font-semibold">{t('common:today')}</span>}
        </h2>
        {score && <ScoreMark score={score} graded={isGraded(score, date, today)} />}
      </div>
      <Lines title={t('tasks')} label={t('tasksOf', { day: dayName(date) })} tasks={tasks.filter((task) => task.plannedTime === null)} date={date}>
        {expected.map(({ id, title, project }) => (
          <li key={id} className="flex min-h-11 items-center gap-2 border-b border-line text-sm text-soft">
            <Repeat aria-hidden className="mx-3.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1 py-2">
              <Link to={`/tasks/${id}`} className="underline-offset-4 [overflow-wrap:anywhere] hover:underline"><bdi>{title}</bdi></Link>
              <div><ProjectMark project={project} /></div>
            </div>
            <span className="sr-only">{t('repeats')}</span>
          </li>
        ))}
        {landed(false)}
      </Lines>
      <Lines title={t('appointments')} label={t('appointmentsOf', { day: dayName(date) })} tasks={appointments} date={date} timed>{landed(true)}</Lines>
      <div className="mt-auto pt-3">
        {page && (
          <>
            <PaperText
              label={t('note')}
              name={t('noteOf', { day: dayName(date) })}
              stored={page.note}
              send={(note) => mutateAsync({ params: { date }, body: { note } })}
              rows={2}
              className="pb-2"
            />
            <Water date={date} stored={page.water} />
          </>
        )}
      </div>
    </section>
  );
}

interface LinesProps {
  title: string;
  label: string;
  tasks: Task[];
  date: LocalDate;
  timed?: boolean;
  children?: ReactNode;
}

function Lines({ title, label, tasks, date, timed = false, children }: LinesProps) {
  const { t } = useText('sheet');
  const past = date < useToday();
  const empty = tasks.length + Children.count(children) === 0;
  return (
    <div className="px-1 pt-3 sm:px-2">
      <h3 className="px-2 text-sm font-semibold text-soft">{title}</h3>
      {!empty && <ul ref={smoothList} aria-label={label} className="-ms-[3px]">{tasks.map((task) => <Line key={task.id} task={task} />)}{children}</ul>}
      {past ? empty && <p className="px-2 py-1.5 text-sm text-soft">{t('none')}</p> : <WriteLine date={date} timed={timed} />}
    </div>
  );
}

function Line({ task }: { task: Task }) {
  const { t, locale } = useText();
  const { complete, reopen } = useTaskActions();
  const done = task.status === 'done';
  const drag = useDraggable({ id: task.id, attributes: { roleDescription: t('sheet:drag.kind') } });
  const torn = drag.isDragging;
  return (
    <DragRow drag={drag} handle={t('sheet:drag.handle', { title: task.title })} className="flex items-start">
      {/* The hole in the paper, in the shape of the piece that is held. */}
      {torn && <span aria-hidden style={{ clipPath: tornShape(task.id) }} className="absolute inset-0 bg-line" />}
      <CheckMark done={done} label={t('finishTask', { title: task.title })} onPress={() => void (done ? reopen(task) : complete(task))} />
      <div className={clsx('relative min-w-0 flex-1 border-b py-2 pe-2', torn ? 'border-transparent opacity-50' : 'border-line')}>
        {task.plannedTime && <span className="me-2 text-sm font-semibold whitespace-nowrap">{formatTime(task.plannedTime, locale)}</span>}
        <Link
          to={`/tasks/${task.id}`}
          dir="auto"
          className={clsx('decoration-1 underline-offset-4 transition-colors [overflow-wrap:anywhere]', done ? 'text-soft line-through decoration-green' : 'hover:underline')}
        >
          {task.title}
        </Link>
        <div className="text-sm text-soft"><ProjectMark project={task.project} /></div>
      </div>
    </DragRow>
  );
}

/** A copy that was just put down, until the day has it. */
function LandedLine({ task }: { task: Task }) {
  return (
    <li className="py-1 drop-shadow-[0_0_0.75px_var(--line-strong)] transition ease-out starting:-translate-y-1 starting:opacity-0">
      <TornPaper task={task} />
    </li>
  );
}

const plain = 'h-11 min-w-0 border-b border-dashed border-line-strong bg-transparent text-base placeholder:text-soft md:text-[0.9375rem]';

/** The next empty line of the paper: write and press Enter. */
function WriteLine({ date, timed }: { date: LocalDate; timed: boolean }) {
  const { t } = useText('sheet');
  const dayName = useDayName();
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  /** Stays for the next lines too. Without one a task goes to the inbox project. */
  const [project, setProject] = useState<ProjectChoice>();
  const [wrong, setWrong] = useState<string>();
  const clock = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const adding = useAction('createTask', {
    scope: { id: useId() },
    onError: (failure, { body }) => {
      setWrong(errorText(failure));
      // Back into the line, unless something else is being written there by now.
      setTitle((now) => now || body.title);
      setTime((now) => now || (body.plannedTime ?? ''));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const written = title.trim();
    if (!written) return;
    if (timed && !time) {
      setWrong(t('needsTime'));
      clock.current?.focus();
      return;
    }
    setWrong(undefined);
    setTitle('');
    setTime('');
    field.current?.focus();
    adding.mutate({ body: { title: written, plannedDate: date, plannedTime: timed ? time : undefined, projectId: project?.id } });
  }

  const day = dayName(date);
  return (
    <form onSubmit={submit} className="px-2">
      <div className="flex gap-2">
        {timed && (
          <input ref={clock} type="time" aria-label={`${t('time')}، ${day}`} value={time} onChange={(event) => setTime(event.target.value)} className={clsx(plain, 'w-26 shrink-0')} />
        )}
        <input
          ref={field}
          dir="auto"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={t(timed ? 'addAppointmentTo' : 'addTo', { day })}
          placeholder={t(timed ? 'writeAppointment' : 'write')}
          maxLength={200}
          enterKeyHint="done"
          autoComplete="off"
          className={clsx(plain, 'flex-1')}
        />
        <ProjectMenu
          chosen={project}
          onPick={setProject}
          returnFocus={field}
          trigger={<IconButton icon={Folder} label={t('projectFor', { line: t(timed ? 'addAppointmentTo' : 'addTo', { day }) })} />}
        />
        {/* Enter in either field sends only when there is a button to press. */}
        <button type="submit" className="sr-only" tabIndex={-1}>{t('common:add')}</button>
      </div>
      {project && (
        <p className="flex items-center gap-1.5 pt-1 text-sm text-soft">
          <AreaSquare color={project.color} />
          <span className="sr-only">{t('common:project')}: </span>
          <bdi className="min-w-0 truncate">{project.name}</bdi>
        </p>
      )}
      {wrong && <p role="alert" className="pt-1 text-sm font-medium">{wrong}</p>}
    </form>
  );
}
