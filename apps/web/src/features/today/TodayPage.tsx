import type { Task, Today } from '@life/contract';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { AddTaskLine } from '@/tasks/AddTaskLine';
import { useShownTasks } from '@/tasks/guesses';
import { DayLoad } from '@/tasks/DayLoad';
import { ErrorNote } from '@/ui/ErrorNote';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { useDocumentTitle } from '@/ui/useDocumentTitle';
import { Attention } from './Attention';
import { EmptyDay } from './EmptyDay';
import { LateTasks } from './LateTasks';
import { Leaf } from './Leaf';
import { OrderedTasks } from './OrderedTasks';
import { RunningPanel } from './RunningPanel';
import { Suggestions } from './Suggestions';
import { useFocusOnTask } from './useFocusOnTask';
import { useTurningDay } from './useTurningDay';

export default function TodayPage() {
  const { t } = useText('today');
  useDocumentTitle(t('common:nav.today'));
  const query = useApi('today');
  const day = useTurningDay(query.data?.date, () => void query.refetch({ cancelRefetch: false }));
  // After midnight the loaded lists are about yesterday until the new ones arrive. What is running still runs.
  const today = query.data?.date === day ? query.data : undefined;
  const shown = useShownTasks(query.data ? everyTask(query.data) : []);
  const running = shown.find((task) => task.status === 'running');
  const focusOnTask = useFocusOnTask();

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[18rem_minmax(0,1fr)] md:items-start md:gap-6">
      <Leaf day={day} />
      <div {...focusOnTask} className="min-w-0 outline-none">
        <Sheet>
          {running && <RunningPanel task={running} />}
          <AddTaskLine />
          {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
          {today && <Lists today={today} shown={shown} running={running} />}
          {!today && !query.error && <Placeholder />}
        </Sheet>
      </div>
    </div>
  );
}

const everyTask = ({ running, tasks, overdue }: Today): Task[] => [...(running ? [running] : []), ...tasks, ...overdue];

/** `shown` are the same tasks as they look with what the person just did, before the server has answered. */
function Lists({ today, shown, running }: { today: Today; shown: Task[]; running?: Task }) {
  const { t } = useText('today');
  const done = new Set(shown.filter((task) => task.status === 'done').map((task) => task.id));
  // A task that was just checked keeps its place until the server agrees, so its mark is seen being drawn.
  // One that was running comes from its panel, and goes straight to its place at the end.
  const isAtEnd = (task: Task) => task.status === 'done' || (task.status === 'running' && done.has(task.id));

  const tasks = today.tasks.filter((task) => task.id !== running?.id);
  const late = today.overdue.filter((task) => task.id !== running?.id);
  const waiting = tasks.filter((task) => !isAtEnd(task));
  const isForToday = (task: Task) => task.plannedDate === today.date && !done.has(task.id);
  const planned = shown.filter((task) => isForToday(task) || (task.id === running?.id && !done.has(task.id)));
  const finished = today.tasks.filter((task) => done.has(task.id)).length;

  return (
    <>
      {tasks.length > 0 && (
        <SheetPart
          title={t('tasks')}
          aside={<p className="text-sm text-soft">{t('finishedOf', { done: finished, total: today.tasks.length })}</p>}
        >
          <DayLoad
            tasks={[...new Map(planned.map((task) => [task.id, task])).values()]}
            workedSeconds={today.summary.trackedSeconds}
            className="flex flex-wrap gap-x-4 px-3 pb-2 text-sm text-soft sm:px-4"
          />
          <OrderedTasks
            tasks={waiting.filter((task) => task.plannedDate === today.date)}
            others={[...waiting.filter((task) => task.plannedDate !== today.date), ...tasks.filter(isAtEnd)]}
            first={running?.plannedDate === today.date ? running : undefined}
            label={t('tasks')}
          />
        </SheetPart>
      )}
      {tasks.length === 0 && !running && <EmptyDay />}
      {late.length > 0 && <LateTasks tasks={late} />}
      {today.attention.length > 0 && <Attention items={today.attention} />}
      {today.suggestions.length > 0 && <Suggestions items={today.suggestions} />}
    </>
  );
}
