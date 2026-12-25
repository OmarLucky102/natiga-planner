import { type LocalDate, localDate, type Task } from '@life/contract';
import clsx from 'clsx';
import { useRef } from 'react';
import { Link } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useShownTask } from '@/tasks/guesses';
import { useDayName } from '@/tasks/useDayName';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { ProjectMark } from '@/ui/ProjectMark';
import { ExternalLink } from './ExternalLink';

/** The part of the day's plan that nothing was done for. */
export function Untouched({ tasks, date }: { tasks: Task[]; date: LocalDate }) {
  const { t } = useText('year');
  const past = date < useToday();
  const title = t(past ? 'details.missed' : 'details.planned');
  return (
    <section aria-label={title} className="px-4 py-2">
      <h3 className={clsx('py-1 text-lg font-semibold', past && 'text-red')}>{title}</h3>
      <ul>
        {tasks.map((task) => <UntouchedTask key={task.id} task={task} date={date} past={past} />)}
      </ul>
    </section>
  );
}

function UntouchedTask({ task, date, past }: { task: Task; date: LocalDate; past: boolean }) {
  const { t } = useText('year');
  const { timeZone } = useMe();
  const today = useToday();
  const dayName = useDayName();
  const { move } = useTaskActions();
  const shown = useShownTask(task);
  const link = useRef<HTMLAnchorElement>(null);

  function whereNow(): string | undefined {
    if (shown.completedAt) return t('details.finishedOn', { day: dayName(localDate(Date.parse(shown.completedAt), timeZone)) });
    if (shown.plannedDate === null) return t('details.takenOff');
    if (shown.plannedDate !== date) return t('details.movedTo', { day: dayName(shown.plannedDate) });
    return past ? t('details.stillHere') : undefined;
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 py-1">
      <div className="min-w-0 flex-1 basis-48">
        <Link
          ref={link}
          to={`/tasks/${task.id}`}
          className="flex min-h-11 items-center underline-offset-4 [overflow-wrap:anywhere] hover:underline md:min-h-9"
        >
          <bdi>{task.title}</bdi>
        </Link>
        <div className="flex flex-wrap gap-x-4 text-sm text-soft">
          <ProjectMark project={task.project} />
          <span>{whereNow()}</span>
        </div>
      </div>
      {task.url && <ExternalLink url={task.url} name={task.title} />}
      {past && shown.status !== 'done' && shown.plannedDate !== today && (
        <Button
          size="sm"
          aria-label={t('details.moveTaskToToday', { title: task.title })}
          onClick={() => {
            // The button goes away with the move.
            link.current?.focus();
            void move([task], today);
          }}
        >
          {t('details.moveToToday')}
        </Button>
      )}
    </li>
  );
}
