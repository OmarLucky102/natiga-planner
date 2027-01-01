import type { Suggestion } from '@life/contract';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { smoothList } from '@/lib/motion';
import { useShownTasks } from '@/tasks/guesses';
import { useTaskActions } from '@/tasks/useTaskActions';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { ProjectMark } from '@/ui/ProjectMark';
import { SheetPart } from '@/ui/Sheet';

/** What could still be done today, with why, and one press to plan it. */
export function Suggestions({ items }: { items: Suggestion[] }) {
  const { t, locale } = useText('today');
  const today = useToday();
  const { move } = useTaskActions();
  const shown = useShownTasks(items.map(({ task }) => task));
  // One that was just planned leaves at once, and comes back if the server refuses.
  const left = items.flatMap(({ reason }, index) => {
    const task = shown[index];
    return task && task.plannedDate === null && (task.status === 'todo' || task.status === 'started') ? [{ task, reason }] : [];
  });
  if (left.length === 0) return null;

  return (
    <SheetPart title={t('suggestions.title')}>
      <ul ref={smoothList} aria-label={t('suggestions.title')} className="divide-y divide-dashed divide-line">
        {left.map(({ task, reason }) => (
          <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4">
            <div className="min-w-0 flex-1 basis-56">
              <Link to={`/tasks/${task.id}`} dir="auto" className="font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline">{task.title}</Link>
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-soft">
                <ProjectMark project={task.project} />
                <span>{t(`suggestions.${reason}`, { time: durationText(task.trackedSeconds, locale), context: task.project.kind })}</span>
                {task.plannedMinutes !== null && <span>{t('common:estimate', { estimate: durationText(task.plannedMinutes * 60, locale) })}</span>}
              </p>
            </div>
            <Button size="sm" icon={Plus} aria-label={t('suggestions.addNamed', { title: task.title })} onClick={() => void move([task], today)}>
              {t('suggestions.add')}
            </Button>
          </li>
        ))}
      </ul>
    </SheetPart>
  );
}
