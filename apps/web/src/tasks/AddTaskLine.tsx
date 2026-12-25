import { addDays, type LocalDate, type Priority, type ProjectRef, type RequestOf, type Task } from '@life/contract';
import { Calendar, Clock, Plus, X } from 'lucide-react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { errorText } from '@/ui/errorText';
import { Input } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuChoice, MenuItem } from '@/ui/Menu';
import { AreaSquare } from '@/ui/ProjectMark';
import { useToast } from '@/ui/Toasts';
import { PickDayDialog } from './PickDayDialog';
import { PriorityMark, PriorityMenu } from './PriorityMark';
import { useDayName } from './useDayName';

type ProjectChoice = Pick<ProjectRef, 'id' | 'name' | 'color'>;

type NewTask = RequestOf<'createTask'>['body'];

interface Refused {
  task: NewTask;
  reason: string;
  /** Its title went back into the field, to be sent again from there. */
  inField: boolean;
}

interface AddTaskLineProps {
  /** Where new tasks go unless another day is picked: today when left out, null for no day. Not a past day. */
  day?: LocalDate | null;
  /** Without one, new tasks go to the inbox project. */
  project?: ProjectChoice;
}

/** A title and Enter is enough. The field keeps the focus for the next task. */
export function AddTaskLine({ day, project }: AddTaskLineProps) {
  const { t } = useText();
  const today = useToday();
  const dayName = useDayName();
  const toast = useToast();
  const field = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  // A pick belongs to the default it was made against: on another day's screen the new default counts again.
  const [pickedDay, setPickedDay] = useState<{ insteadOf: typeof day; day: LocalDate | null }>();
  const [pickedProject, setPickedProject] = useState<{ insteadOf?: string; project: ProjectChoice }>();
  // These two are about one task, so they start again with each.
  const [priority, setPriority] = useState<Priority>('normal');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [refused, setRefused] = useState<Refused[]>([]);
  /** The last task went to another day or project than this line is for, so it does not appear beside it. */
  const [elsewhere, setElsewhere] = useState(false);

  const usualDay = day === undefined ? today : day;
  const plannedDate = pickedDay && pickedDay.insteadOf === day ? pickedDay.day : usualDay;
  const chosen = pickedProject && pickedProject.insteadOf === project?.id ? pickedProject.project : project;

  const adding = useAction('createTask', {
    // One after another, so tasks keep the order they were written in.
    scope: { id: useId() },
    onError: (failure, { body: task }) => {
      const reason = errorText(failure);
      // Gone when the person has left the screen.
      if (!field.current) {
        toast({ text: `${t('taskNotAdded', { title: task.title })} ${reason}` });
        return;
      }
      const inField = field.current.value === '';
      if (inField) refill(task);
      setRefused((all) => [...all, { task, reason, inField }]);
    },
  });

  function refill(task?: NewTask) {
    setTitle(task?.title ?? '');
    setPriority(task?.priority ?? 'normal');
    setMinutes(task?.plannedMinutes ?? null);
  }

  function send(task: NewTask) {
    setElsewhere(task.plannedDate !== usualDay || (project !== undefined && task.projectId !== project.id));
    adding.mutate({ body: task });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    field.current?.focus();
    const written = title.trim();
    if (!written) return;
    refill();
    // A refused title that went back into the field is replaced by what it was changed into.
    setRefused((all) => all.filter(({ inField }) => !inField));
    send({
      title: written,
      plannedDate,
      projectId: chosen?.id,
      // Left out when nothing was chosen.
      priority: priority === 'normal' ? undefined : priority,
      plannedMinutes: minutes ?? undefined,
    });
  }

  function write(value: string) {
    setTitle(value);
    // Emptied: whatever comes next is another task.
    if (value === '') setRefused((all) => all.map((entry) => ({ ...entry, inField: false })));
  }

  function forget(entry: Refused) {
    field.current?.focus();
    setRefused((all) => all.filter((other) => other !== entry));
  }

  function retry(entry: Refused) {
    forget(entry);
    if (entry.inField && title.trim() === entry.task.title) refill();
    send(entry.task);
  }

  function addedText({ title, plannedDate: on, project: into }: Task) {
    if (!elsewhere) return t('taskAdded', { title });
    if (project && into.id !== project.id) return t('taskAddedToProject', { title, project: into.name });
    return on === null ? t('taskAddedNoDay', { title }) : t('taskAddedOnDay', { title, day: dayName(on) });
  }

  return (
    <form onSubmit={submit} className="px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={field}
          value={title}
          onChange={(event) => write(event.target.value)}
          aria-label={t('newTask')}
          placeholder={t('newTaskPlaceholder')}
          maxLength={200}
          enterKeyHint="done"
          autoComplete="off"
          className="flex-1 basis-60"
        />
        <ProjectChip chosen={chosen} field={field} onPick={(next) => setPickedProject({ insteadOf: project?.id, project: next })} />
        <DayChip day={plannedDate} field={field} onPick={(next) => setPickedDay({ insteadOf: day, day: next })} />
        <PriorityChip priority={priority} field={field} onPick={setPriority} />
        <TimeChip minutes={minutes} field={field} onPick={setMinutes} />
        <Button type="submit" look="primary" size="sm" icon={Plus} className="ms-auto">{t('add')}</Button>
      </div>
      {refused.map((entry, index) => (
        <div key={index} role="alert" className="flex flex-wrap items-center justify-end gap-x-2 pt-2 text-sm">
          <p className="min-w-0 flex-1 basis-56 font-medium [overflow-wrap:anywhere]">
            {t('taskNotAdded', { title: entry.task.title })} {entry.reason}
          </p>
          <Button size="sm" onClick={() => retry(entry)}>{t('retry')}</Button>
          <IconButton icon={X} label={t('close')} onClick={() => forget(entry)} />
        </div>
      ))}
      <p role="status" className={elsewhere && adding.data ? 'pt-2 text-sm [overflow-wrap:anywhere]' : 'sr-only'}>
        {adding.data && addedText(adding.data)}
      </p>
    </form>
  );
}

interface ChipProps<Value> {
  /** Gets the focus back after picking, so Enter adds the task. */
  field: React.RefObject<HTMLInputElement | null>;
  onPick: (value: Value) => void;
}

function PriorityChip({ priority, field, onPick }: ChipProps<Priority> & { priority: Priority }) {
  const { t } = useText();
  return (
    <PriorityMenu
      priority={priority}
      onPick={onPick}
      returnFocus={field}
      trigger={<Button size="sm"><span className="sr-only">{t('priority.label')}: </span><PriorityMark priority={priority} /></Button>}
    />
  );
}

/** Usual lengths. Any other can be written on the task's own page. */
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

function TimeChip({ minutes, field, onPick }: ChipProps<number | null> & { minutes: number | null }) {
  const { t, locale } = useText();
  return (
    <Menu
      align="start"
      returnFocus={field}
      trigger={
        <Button size="sm" icon={Clock}>
          {minutes === null ? t('estimateLabel') : <><span className="sr-only">{t('estimateLabel')}: </span>{durationText(minutes * 60, locale)}</>}
        </Button>
      }
    >
      {LENGTHS.map((each) => <MenuChoice key={each} checked={each === minutes} onSelect={() => onPick(each)}>{durationText(each * 60, locale)}</MenuChoice>)}
      <MenuChoice checked={minutes === null} onSelect={() => onPick(null)}>{t('estimateNone')}</MenuChoice>
    </Menu>
  );
}

function DayChip({ day, field, onPick }: ChipProps<LocalDate | null> & { day: LocalDate | null }) {
  const { t } = useText();
  const today = useToday();
  const dayName = useDayName();
  const [asking, setAsking] = useState(false);
  const tomorrow = addDays(today, 1);
  return (
    <>
      <Menu
        align="start"
        returnFocus={field}
        trigger={
          <Button size="sm" icon={Calendar}>
            <span className="sr-only">{t('day')}: </span>
            {day === null ? t('noDay') : dayName(day)}
          </Button>
        }
      >
        <MenuChoice checked={day === today} onSelect={() => onPick(today)}>{t('today')}</MenuChoice>
        <MenuChoice checked={day === tomorrow} onSelect={() => onPick(tomorrow)}>{t('tomorrow')}</MenuChoice>
        <MenuChoice checked={day === null} onSelect={() => onPick(null)}>{t('noDay')}</MenuChoice>
        <MenuChoice checked={day !== null && day !== today && day !== tomorrow} onSelect={() => setAsking(true)}>{t('pickDay')}</MenuChoice>
      </Menu>
      <PickDayDialog open={asking} onOpenChange={setAsking} day={day} onPick={onPick} returnFocus={field} />
    </>
  );
}

function ProjectChip({ chosen, field, onPick }: ChipProps<ProjectChoice> & { chosen?: ProjectChoice }) {
  const { t } = useText();
  const [opened, setOpened] = useState(false);
  const projects = useApi('listProjects', { query: { status: 'active' } }, { enabled: opened });
  return (
    <Menu
      align="start"
      returnFocus={field}
      onOpenChange={(open) => {
        if (!open) return;
        setOpened(true);
        if (projects.error) void projects.refetch();
      }}
      trigger={
        <Button size="sm" className="max-w-52">
          {chosen ? (
            <>
              <AreaSquare color={chosen.color} />
              <span className="sr-only">{t('project')}: </span>
              <bdi className="truncate">{chosen.name}</bdi>
            </>
          ) : t('project')}
        </Button>
      }
    >
      {projects.data?.map((project) => (
        <MenuChoice key={project.id} checked={project.id === chosen?.id} onSelect={() => onPick(project)}>
          <AreaSquare color={project.color} />
          <bdi className="truncate">{project.name}</bdi>
        </MenuChoice>
      ))}
      {!projects.data && <MenuItem disabled>{projects.error ? errorText(projects.error) : t('loading')}</MenuItem>}
    </Menu>
  );
}
