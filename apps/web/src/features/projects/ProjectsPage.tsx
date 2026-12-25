import { type Project, type ProjectKind, zProjectKind } from '@life/contract';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { Button } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { FoldMark } from './FoldMark';
import { ProjectDialog } from './ProjectDialog';
import { ProjectList } from './ProjectList';

export default function ProjectsPage() {
  const { t } = useText('projects');
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const kind = zProjectKind.safeParse(search.get('kind')).data;
  const [adding, setAdding] = useState(false);
  const query = useApi('listProjects', {});

  const choose = (next: ProjectKind | undefined) => setSearch(next ? { kind: next } : {}, { replace: true, preventScrollReset: true });

  return (
    <>
      <PageTitle title={t('title')}>
        <Button look="primary" icon={Plus} onClick={() => setAdding(true)}>{t('new')}</Button>
      </PageTitle>
      <Sheet>
        <div role="group" aria-label={t('filter.label')} className="flex flex-wrap gap-2 px-3 py-2.5 sm:px-4">
          {([undefined, 'project', 'course'] as const).map((choice) => (
            <Button
              key={choice ?? 'all'}
              size="sm"
              look={choice === kind ? 'primary' : 'quiet'}
              aria-pressed={choice === kind}
              onClick={() => choose(choice)}
            >
              {t(`filter.${choice ?? 'all'}`)}
            </Button>
          ))}
        </div>
        {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
        {query.data && <Groups projects={query.data.filter((project) => !kind || project.kind === kind)} kind={kind} />}
        {!query.data && !query.error && <Placeholder lines={4} />}
      </Sheet>
      {adding && (
        <ProjectDialog kind={kind} onClose={() => setAdding(false)} onSaved={({ id }) => void navigate(`/projects/${id}`)} />
      )}
    </>
  );
}

function Groups({ projects, kind }: { projects: Project[]; kind?: ProjectKind }) {
  const { t } = useText('projects');
  const having = (status: Project['status']) => projects.filter((project) => project.status === status);
  const active = having('active');
  const onlyInbox = projects.every((project) => project.isInbox);
  const noneActive = active.every((project) => project.isInbox);

  return (
    <>
      {active.length > 0 && (
        <SheetPart title={t('active')}><ProjectList projects={active} label={t('active')} /></SheetPart>
      )}
      {noneActive && <EmptyNote>{t(onlyInbox ? `empty.${kind ?? 'all'}` : 'noneActive')}</EmptyNote>}
      {(['paused', 'done'] as const).map((status) => {
        const found = having(status);
        if (found.length === 0) return null;
        const title = t(status, { number: found.length });
        return (
          <details key={status}>
            <summary className="flex min-h-12 items-center px-3 font-semibold -outline-offset-2 hover:bg-sunk sm:px-4">
              <FoldMark />{title}
            </summary>
            <div className="border-t border-line"><ProjectList projects={found} label={title} /></div>
          </details>
        );
      })}
    </>
  );
}
