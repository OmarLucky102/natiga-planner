import type { LocalDate, Project, Task } from '@life/contract';
import clsx from 'clsx';
import { CalendarPlus } from 'lucide-react';
import { type ReactNode, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { InSteps } from '@/features/projects/InSteps';
import { useText } from '@/i18n';
import { smoothList } from '@/lib/motion';
import { CheckMark } from '@/tasks/CheckMark';
import { PriorityMark } from '@/tasks/PriorityMark';
import { PickDayDialog } from '@/tasks/PickDayDialog';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { Field, Select } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/ui/Menu';
import { DraggableRow } from './DraggableRow';

interface UnplannedProps {
  /** Active projects and courses. */
  projects: Project[];
  chosen?: Project;
  /** Whether it is unfolded from the start. */
  startsOpen: boolean;
  onChoose: (projectId: string) => void;
  tasks: Task[];
  /** The days of this week that a task can still be planned for. */
  days: LocalDate[];
  /** Stands in for the list while it is loading or when it failed. */
  notice?: ReactNode;
}

/** Tasks without a day, of one project at a time, so that lessons can be spread over the week. Folded until it fits beside the days. */
export function Unplanned({ projects, chosen, startsOpen, onChoose, tasks, days, notice }: UnplannedProps) {
  const { t } = useText('week');
  const heading = useId();
  const [open, setOpen] = useState(startsOpen);
  const inboxFirst = [...projects.filter((project) => project.isInbox), ...projects.filter((project) => !project.isInbox)];

  function toggle() {
    setOpen(!open);
    // Chosen, so that the list is still open after a look at one of its tasks.
    if (!open && chosen) onChoose(chosen.id);
  }

  return (
    <section aria-labelledby={heading} className="border-t border-line xl:border-s xl:border-t-0">
      <div className="flex min-h-12 items-center justify-between gap-3 px-3 py-1">
        <h2 id={heading} className="font-semibold">{t('unplanned.title')}</h2>
        <Button size="sm" aria-expanded={open} onClick={toggle} className="xl:hidden">
          {t(open ? 'common:close' : 'unplanned.show')}
        </Button>
      </div>
      <div className={clsx(!open && 'max-xl:hidden')}>
        {chosen && (
          <Field label={t('unplanned.from')} className="px-3 pb-3">
            <Select value={chosen.id} onChange={(event) => onChoose(event.target.value)}>
              {inboxFirst.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </Select>
          </Field>
        )}
        {notice}
        {!notice && chosen && tasks.length === 0 && <div className="-mx-1"><EmptyNote>{t('unplanned.empty', { name: chosen.name })}</EmptyNote></div>}
        {!notice && tasks.length > 0 && (
          <InSteps key={chosen?.id} items={tasks}>
            {(shown) => (
              <ul ref={smoothList} aria-labelledby={heading} className="divide-y divide-dashed divide-line border-t border-line xl:max-h-[70dvh] xl:overflow-y-auto">
                {shown.map((task) => <DraggableRow key={task.id} task={task}><UnplannedRow task={task} days={days} /></DraggableRow>)}
              </ul>
            )}
          </InSteps>
        )}
      </div>
    </section>
  );
}

/** What this list is for is giving a task its day, so that takes the place of Start, and a long course stays one line a lesson. */
function UnplannedRow({ task, days }: { task: Task; days: LocalDate[] }) {
  const { t } = useText('week');
  const dayName = useDayName();
  const { complete, reopen, move } = useTaskActions();
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const { title } = task;
  const done = task.status === 'done';

  return (
    <div className="flex items-start pe-1">
      <CheckMark done={done} label={t('common:finishTask', { title })} onPress={() => void (done ? reopen(task) : complete(task))} />
      <div className="min-w-0 flex-1 py-2.5 ps-1">
        <Link to={`/tasks/${task.id}`} className={clsx('block underline-offset-4 [overflow-wrap:anywhere] hover:underline', done && 'text-soft')}>
          <bdi>{title}</bdi>
        </Link>
        {!done && <span className="text-sm"><PriorityMark priority={task.priority} /></span>}
      </div>
      {!done && (
        <Menu trigger={<IconButton ref={trigger} icon={CalendarPlus} label={t('unplanned.addToDay', { title })} className="md:mt-1" />}>
          {days.map((day) => <MenuItem key={day} onSelect={() => void move([task], day)}>{dayName(day)}</MenuItem>)}
          {days.length > 0 && <MenuSeparator />}
          <MenuItem onSelect={() => setAsking(true)}>{t('common:pickDay')}</MenuItem>
        </Menu>
      )}
      {asking && (
        <PickDayDialog open onOpenChange={setAsking} day={null} onPick={(day) => void move([task], day)} returnFocus={trigger} />
      )}
    </div>
  );
}
