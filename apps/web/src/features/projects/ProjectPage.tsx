import { zId } from '@life/contract';
import { Link, useNavigate, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { useToday } from '@/app/session';
import { IdeasPart } from '@/features/brain/IdeaList';
import { useFocusOnTask } from '@/features/today/useFocusOnTask';
import { YearGrid } from '@/features/year/YearGrid';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { buttonStyle } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { FinishedTasks } from './FinishedTasks';
import { OpenTasks } from './OpenTasks';
import { ProjectActions } from './ProjectActions';
import { ProjectFacts } from './ProjectFacts';

export default function ProjectPage() {
  const { id } = useParams();
  const known = zId.safeParse(id);
  // Another project is another page: nothing of the one before stays on screen.
  return known.success ? <ProjectScreen key={known.data} id={known.data} /> : <NotFoundPage />;
}

function ProjectScreen({ id }: { id: string }) {
  const { t } = useText('projects');
  const focusOnTask = useFocusOnTask();
  const query = useApi('getProject', { params: { id } });
  const open = useApi('listTasks', { query: { projectId: id, state: 'open' } });
  const project = query.data;

  if (!project) {
    const missing = query.error?.code === 'NOT_FOUND';
    return (
      <>
        <PageTitle title={t(query.error ? 'title' : 'common:loading')} />
        <Sheet>
          {query.error ? (
            <ErrorNote failure={query.error} onRetry={missing ? undefined : () => void query.refetch()} busy={query.isFetching} />
          ) : <Placeholder lines={6} />}
          {missing && <div className="p-4"><Link to="/projects" className={buttonStyle()}>{t('backToAll')}</Link></div>}
        </Sheet>
      </>
    );
  }

  return (
    <>
      <PageTitle title={project.name}><ProjectActions project={project} openTasks={open.data} /></PageTitle>
      <div {...focusOnTask} className="outline-none">
        <Sheet>
          {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
          <ProjectFacts project={project} />
          <ProjectYear id={id} />
          <OpenTasks project={project} tasks={open.data}>
            {open.error && <ErrorNote failure={open.error} onRetry={() => void open.refetch()} busy={open.isFetching} />}
          </OpenTasks>
          <IdeasPart about={{ kind: 'project', id: project.id, name: project.name }} />
          {project.doneTasks > 0 && <FinishedTasks project={project} />}
        </Sheet>
      </div>
    </>
  );
}

function ProjectYear({ id }: { id: string }) {
  const { t } = useText('projects');
  const navigate = useNavigate();
  const year = Number(useToday().slice(0, 4));
  const query = useApi('year', { params: { year }, query: { projectId: id } });
  return (
    <SheetPart title={t('yearOf', { year })}>
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && (
        <div className="px-3 pt-1 pb-4 sm:px-4">
          <YearGrid year={query.data} onSelect={(date) => void navigate(`/year/${year}?projectId=${id}&day=${date}`)} />
        </div>
      )}
      {!query.data && !query.error && <Placeholder />}
    </SheetPart>
  );
}
