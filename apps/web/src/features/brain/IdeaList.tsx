import type { Idea, IdeaLink } from '@life/contract';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { smoothList } from '@/lib/motion';
import { useDayName } from '@/tasks/useDayName';
import { ErrorNote } from '@/ui/ErrorNote';
import { SheetPart } from '@/ui/Sheet';
import { AddIdea } from './AddIdea';
import { LinkChips } from './LinkField';

/** Ideas to read, each leading to its own page. `here` is not repeated among their links. */
export function IdeaList({ ideas, here }: { ideas: Idea[]; here?: string }) {
  const { t } = useText('brain');
  const dayName = useDayName();
  return (
    <ul ref={smoothList} aria-label={t('ideas')} className="divide-y divide-dashed divide-line">
      {ideas.map(({ id, text, date, links }) => {
        const others = links.filter((link) => link.id !== here);
        return (
          <li key={id} className="px-3 py-2.5 sm:px-4">
            <Link to={`/ideas/${id}`} dir="auto" className="line-clamp-4 font-hand leading-7 [overflow-wrap:anywhere] whitespace-pre-line decoration-1 underline-offset-4 hover:underline">{text}</Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-sm text-soft">{dayName(date)}</span>
              <LinkChips links={others} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What was thought about a task or a project, on its own page. */
export function IdeasPart({ about }: { about: IdeaLink & { kind: 'task' | 'project' } }) {
  const { t } = useText('brain');
  const query = useApi('listIdeas', { query: about.kind === 'task' ? { taskId: about.id } : { projectId: about.id } });
  return (
    <SheetPart title={t('ideas')}>
      <AddIdea about={about} />
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && query.data.ideas.length > 0 && <div className="border-t border-dashed border-line"><IdeaList ideas={query.data.ideas} here={about.id} /></div>}
    </SheetPart>
  );
}
