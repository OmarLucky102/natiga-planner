import { addDays, type Label, type Priority, type Task } from '@life/contract';
import clsx from 'clsx';
import { EllipsisVertical, Pause, Play, Repeat } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatTime } from '@/lib/format';
import { KindChip, kindOf, LabelLink } from '@/labels/LabelChip';
import { LabelMenu } from '@/labels/LabelMenu';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { durationText } from '@/ui/durationText';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/ui/Menu';
import { ProjectMark } from '@/ui/ProjectMark';
import { CheckMark } from './CheckMark';
import { useShownTask } from './guesses';
import { deleteText } from './deleteText';
import { LiveTimer } from './LiveTimer';
import { PickDayDialog } from './PickDayDialog';
import { PriorityButton } from './PriorityMark';
import { RepeatDialog } from './RepeatDialog';
import { useDayName } from './useDayName';
import { useRepeatText } from './useRepeatText';
import { useTaskActions } from './useTaskActions';

interface TaskRowProps {
  task: Task;
  /** Off on a project's own page. */
  showProject?: boolean;
  /** Names the planned day, where the screen itself does not say it. A late task always says since when. */
  showDay?: boolean;
}

/** One task. Fits narrow columns: the buttons go under the text when there is no room beside it. */
export function TaskRow({ task, showProject = true, showDay = false }: TaskRowProps) {
  const { t } = useText();
  const actions = useTaskActions();
  const shown = useShownTask(task);
  const { title } = shown;
  const done = shown.status === 'done';
  const running = shown.status === 'running';

  return (
    <div className="@container flex flex-wrap items-start py-1.5 ps-(--row-inset) pe-1">
      <div className="flex min-w-0 flex-1 basis-44 items-start">
        <CheckMark
          done={done}
          label={t('finishTask', { title })}
          onPress={() => void (done ? actions.reopen(task) : actions.complete(task))}
        />
        {/* The title's link covers all of the text, so it is easy to hit with a thumb. */}
        <div className="relative min-w-0 flex-1 py-2 ps-1">
          <Link
            to={`/tasks/${task.id}`}
            dir="auto"
            className={clsx('underline-offset-4 [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline', done && 'text-soft')}
          >
            {title}
          </Link>
          <Details
            task={shown}
            showProject={showProject}
            showDay={showDay}
            onPriority={(priority) => void actions.prioritize(task, priority)}
            onLabels={(labels) => void actions.label(task, labels)}
          />
        </div>
      </div>
      <div className="ms-auto flex flex-wrap justify-end">
        {!done && (
          <Button
            size="sm"
            look="pen"
            icon={running ? Pause : Play}
            aria-label={t(running ? 'pauseTask' : 'startTask', { title })}
            onClick={() => void (running ? actions.stop(task) : actions.start(task))}
          >
            {/* In a day of the week there is only room for the icon. */}
            <span className="hidden @[12rem]:inline">{t(running ? 'pause' : 'start')}</span>
          </Button>
        )}
        <TaskMenu task={shown} done={done} actions={actions} />
      </div>
    </div>
  );
}

interface DetailsProps {
  task: Task;
  showProject: boolean;
  showDay: boolean;
  onPriority: (priority: Priority) => void;
  onLabels: (labels: Label[]) => void;
}

function Details({ task, showProject, showDay, onPriority, onLabels }: DetailsProps) {
  const { t, locale } = useText();
  const today = useToday();
  const dayName = useDayName();
  const repeatText = useRepeatText();
  const open = task.status !== 'done';
  const late = open && task.plannedDate !== null && task.plannedDate < today;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft empty:hidden">
      {open && <PriorityButton task={task} onChange={onPriority} />}
      {showProject && <KindChip kind={kindOf(task.project)} />}
      {showProject && <ProjectMark project={task.project} className="relative" />}
      {task.labels.map((label) => <LabelLink key={label.id} label={label} />)}
      {task.plannedTime && <span className={open ? 'font-semibold text-ink' : undefined}>{t('at', { time: formatTime(task.plannedTime, locale) })}</span>}
      <Time task={task} />
      {late && <span className="text-red">{t('lateSince', { day: dayName(task.plannedDate ?? today) })}</span>}
      {showDay && open && !late && <span>{task.plannedDate ? dayName(task.plannedDate) : t('noDay')}</span>}
      {open && task.repeat && (
        <span className="inline-flex items-start gap-1">
          <Repeat aria-hidden className="mt-1 size-3.5 shrink-0" />
          {repeatText(task.repeat)}
        </span>
      )}
      {task.postponedCount > 0 && <span>{t('postponed', { count: task.postponedCount })}</span>}
      {open && <LabelMenu title={task.title} labels={task.labels} onChange={onLabels} />}
    </div>
  );
}

/** Tracked time and estimate, whichever exist. */
function Time({ task }: { task: Task }) {
  const { t, locale } = useText();
  const estimate = task.plannedMinutes === null ? undefined : durationText(task.plannedMinutes * 60, locale);
  if (task.status === 'running') {
    return (
      <span className="inline-flex gap-1">
        <LiveTimer task={task} className="font-semibold text-ink" />
        {estimate && t('ofEstimate', { estimate })}
      </span>
    );
  }
  if (task.trackedSeconds === 0) return estimate ? <span>{t('estimate', { estimate })}</span> : null;
  const time = durationText(task.trackedSeconds, locale);
  return <span>{estimate ? t('trackedOfEstimate', { time, estimate }) : t('tracked', { time })}</span>;
}

function TaskMenu({ task, done, actions }: { task: Task; done: boolean; actions: ReturnType<typeof useTaskActions> }) {
  const { t } = useText();
  const today = useToday();
  const navigate = useNavigate();
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<'day' | 'repeat' | 'delete'>();
  const [deleting, setDeleting] = useState(false);
  const tomorrow = addDays(today, 1);
  const close = () => setAsking(undefined);

  async function remove() {
    setDeleting(true);
    const removed = await actions.remove(task);
    setDeleting(false);
    if (removed) close();
  }

  return (
    <>
      <Menu trigger={<IconButton ref={trigger} icon={EllipsisVertical} label={t('taskMenu', { title: task.title })} />}>
        {!done && (
          <>
            {task.plannedDate !== today && <MenuItem onSelect={() => void actions.move([task], today)}>{t('today')}</MenuItem>}
            {task.plannedDate !== tomorrow && <MenuItem onSelect={() => void actions.move([task], tomorrow)}>{t('tomorrow')}</MenuItem>}
            <MenuItem onSelect={() => setAsking('day')}>{t('pickDay')}</MenuItem>
            {task.plannedDate !== null && <MenuItem onSelect={() => void actions.move([task], null)}>{t('noDay')}</MenuItem>}
            {task.repeat && <MenuItem onSelect={() => void actions.skip(task)}>{t('repeat.skip')}</MenuItem>}
            <MenuSeparator />
            {task.project.kind !== 'course' && <MenuItem onSelect={() => setAsking('repeat')}>{t(task.repeat ? 'repeat.change' : 'repeat.ask')}</MenuItem>}
          </>
        )}
        <MenuItem onSelect={() => void navigate(`/tasks/${task.id}`)}>{t('open')}</MenuItem>
        <MenuItem onSelect={() => setAsking('delete')}>{t('delete')}</MenuItem>
      </Menu>
      {asking === 'day' && (
        <PickDayDialog
          open
          onOpenChange={close}
          day={task.plannedDate}
          onPick={(day) => void actions.move([task], day)}
          returnFocus={trigger}
        />
      )}
      {asking === 'repeat' && <RepeatDialog task={task} onClose={close} returnFocus={trigger} />}
      {asking === 'delete' && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t('deleteTaskTitle', { title: task.title })}
          text={deleteText(t, task)}
          confirmLabel={t('delete')}
          onConfirm={() => void remove()}
          busy={deleting}
          returnFocus={trigger}
        />
      )}
    </>
  );
}
