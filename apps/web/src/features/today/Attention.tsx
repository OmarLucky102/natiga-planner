import type { AttentionItem, ProjectRef, Task } from '@life/contract';
import { useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { useToday } from '@/app/session';
import { StopDialog } from '@/features/task/StopDialog';
import { useText } from '@/i18n';
import { api, serverNow } from '@/lib/api';
import { useShownTask } from '@/tasks/guesses';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button, buttonStyle } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { errorText } from '@/ui/errorText';
import { SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';

/** What is stuck or forgotten: a sentence about each, and one thing to do about it. */
export function Attention({ items }: { items: AttentionItem[] }) {
  const { t } = useText('today');
  return (
    <SheetPart title={t('attention.title')}>
      <ul aria-label={t('attention.title')} className="divide-y divide-dashed divide-line">
        {items.map((item) => (
          <li key={keyOf(item)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4">
            <Item item={item} />
          </li>
        ))}
      </ul>
    </SheetPart>
  );
}

function keyOf(item: AttentionItem): string {
  if (item.type === 'weekBehind') return item.type;
  return `${item.type} ${item.type === 'idle' ? item.project.id : item.task.id}`;
}

function Item({ item }: { item: AttentionItem }) {
  switch (item.type) {
    case 'longRunning': return <LongRunning task={item.task} />;
    case 'postponed': return <Postponed task={item.task} count={item.count} />;
    case 'idle': return <Idle project={item.project} days={item.days} />;
    case 'weekBehind': return <WeekBehind weekStart={item.weekStart} planned={item.planned} done={item.done} />;
  }
}

/** Stands in a translated sentence where its link goes, so that each language puts it in its own place. */
const GAP = '\uFFFC';

function Sentence({ text, link }: { text: string; link: ReactNode }) {
  const [before, after] = text.split(GAP);
  return <p className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">{before}{link}{after}</p>;
}

const NameLink = ({ to, children }: { to: string; children: string }) => (
  <Link to={to} dir="auto" className="font-medium underline underline-offset-4">{children}</Link>
);

function LongRunning({ task }: { task: Task }) {
  const { t, locale } = useText('today');
  const [asking, setAsking] = useState(false);
  const shown = useShownTask(task);
  const seconds = (serverNow() - Date.parse(task.runningSince ?? '')) / 1000;
  return (
    <>
      <Sentence
        text={t('attention.longRunning', { name: GAP, time: durationText(seconds, locale) })}
        link={<NameLink to={`/tasks/${task.id}`}>{task.title}</NameLink>}
      />
      {shown.status === 'running' && <Button size="sm" onClick={() => setAsking(true)}>{t('attention.stopAt')}</Button>}
      {asking && <StopDialog task={task} onClose={() => setAsking(false)} />}
    </>
  );
}

function Postponed({ task, count }: { task: Task; count: number }) {
  const { t } = useText('today');
  const { start } = useTaskActions();
  const { status } = useShownTask(task);
  return (
    <>
      <Sentence text={t('attention.postponed', { name: GAP, count })} link={<NameLink to={`/tasks/${task.id}`}>{task.title}</NameLink>} />
      {(status === 'todo' || status === 'started') && (
        <Button size="sm" icon={Play} aria-label={t('common:startTask', { title: task.title })} onClick={() => void start(task)}>
          {t('common:start')}
        </Button>
      )}
    </>
  );
}

/** Its next open task can be planned from here, which for a course is the next lesson. */
function Idle({ project, days }: { project: ProjectRef; days: number }) {
  const { t } = useText('today');
  const client = useQueryClient();
  const toast = useToast();
  const today = useToday();
  const { move } = useTaskActions();
  const [planning, setPlanning] = useState(false);

  async function planNext() {
    setPlanning(true);
    const input = { query: { projectId: project.id, state: 'open' } } as const;
    try {
      const open = await client.fetchQuery({ queryKey: ['listTasks', input], queryFn: () => api('listTasks', input) });
      const next = open.find((task) => task.plannedDate !== today);
      if (next) await move([next], today);
      else toast({ text: t('attention.allPlanned', { name: project.name }) });
    } catch (failure) {
      toast({ text: errorText(failure) });
    }
    setPlanning(false);
  }

  return (
    <>
      <Sentence
        text={t('attention.idle', { name: GAP, count: days })}
        link={<NameLink to={`/projects/${project.id}`}>{project.name}</NameLink>}
      />
      <Button size="sm" busy={planning} onClick={() => void planNext()}>
        {t(project.kind === 'course' ? 'attention.planLesson' : 'attention.planTask')}
      </Button>
    </>
  );
}

function WeekBehind({ weekStart, planned, done }: { weekStart: string; planned: number; done: number }) {
  const { t } = useText('today');
  return (
    <>
      <Sentence
        text={t('attention.weekBehind', { name: GAP, count: planned, done })}
        link={<NameLink to={`/week/${weekStart}`}>{t('attention.lastWeek')}</NameLink>}
      />
      <Link to="/week" className={buttonStyle('quiet', 'sm')}>{t('attention.planWeek')}</Link>
    </>
  );
}
