import type { Day, DayTask, LocalDate } from '@life/contract';
import { Check, CircleDashed } from 'lucide-react';
import { Link } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { formatClock } from '@/lib/format';
import { durationText } from '@/ui/durationText';
import { ProjectMark } from '@/ui/ProjectMark';
import { ExternalLink } from './ExternalLink';

interface DayGroupProps {
  group: Day['groups'][number];
  /** The project's own link. */
  url: string | null;
  date: LocalDate;
}

/** What was done for one project or course that day. */
export function DayGroup({ group: { project, trackedSeconds, tasks }, url, date }: DayGroupProps) {
  const { t, locale } = useText('year');
  return (
    <section aria-label={project.name} className="px-4 py-2">
      <div className="flex flex-wrap items-center gap-x-4">
        <h3 className="flex min-w-0 items-center text-lg font-semibold">
          <ProjectMark project={project} />
          {url && <ExternalLink url={url} name={project.name} />}
        </h3>
        <p className="text-sm text-soft">{t('details.progress', { done: project.doneTasks, total: project.totalTasks })}</p>
        {trackedSeconds > 0 && <p className="ms-auto font-medium">{durationText(trackedSeconds, locale)}</p>}
      </div>
      <ul>
        {tasks.map((task) => <TaskOfDay key={task.id} task={task} date={date} />)}
      </ul>
    </section>
  );
}

function TaskOfDay({ task, date }: { task: DayTask; date: LocalDate }) {
  const { t, locale } = useText('year');
  const { timeZone } = useMe();
  const today = useToday();
  const clock = (instant: string) => formatClock(instant, locale, timeZone);

  function state(): string {
    if (task.doneThatDay) return t('details.finished');
    if (task.status === 'running') return t('common:runningNow');
    if (task.status === 'done') return t('details.finishedAnotherDay');
    return t(date < today ? 'details.unfinished' : 'details.unfinishedYet');
  }

  return (
    <li className="flex items-start gap-3 py-1">
      {task.doneThatDay
        ? <Check aria-hidden className="mt-3 size-5 shrink-0 stroke-3 text-green md:mt-2" />
        : <CircleDashed aria-hidden className="mt-3 size-5 shrink-0 text-soft md:mt-2" />}
      <div className="min-w-0 flex-1">
        <Link
          to={`/tasks/${task.id}`}
          className="flex min-h-11 items-center underline-offset-4 [overflow-wrap:anywhere] hover:underline md:min-h-9"
        >
          <bdi>{task.title}</bdi>
        </Link>
        <p className="flex flex-wrap gap-x-4 text-sm text-soft">
          <span>{state()}</span>
          {task.trackedSeconds > 0 && <span>{t('common:tracked', { time: durationText(task.trackedSeconds, locale) })}</span>}
          {task.sessions.map(({ startedAt, endedAt }) => (
            <span key={startedAt}>
              {endedAt
                ? t('details.session', { from: clock(startedAt), to: clock(endedAt) })
                : t('details.runningSession', { from: clock(startedAt) })}
            </span>
          ))}
        </p>
      </div>
      {task.url && <ExternalLink url={task.url} name={task.title} />}
    </li>
  );
}
