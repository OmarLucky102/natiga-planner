import type { Project } from '@life/contract';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { KindChip, kindOf, LabelLink } from '@/labels/LabelChip';
import { smoothList } from '@/lib/motion';
import { AreaSquare } from '@/ui/ProjectMark';
import { Progress } from './Progress';
import { WorkFacts } from './WorkFacts';

export function ProjectList({ projects, label }: { projects: Project[]; label: string }) {
  return (
    <ul ref={smoothList} aria-label={label} className="divide-y divide-dashed divide-line">
      {projects.map((project) => <li key={project.id}><ProjectRow project={project} /></li>)}
    </ul>
  );
}

export function ProjectRow({ project }: { project: Project }) {
  const { t } = useText('projects');
  return (
    // The name's link covers the whole row.
    <div className="relative grid gap-x-8 gap-y-2 px-3 py-3 hover:bg-sunk sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:px-4">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <AreaSquare color={project.color} />
          <Link
            to={`/projects/${project.id}`}
            dir="auto"
            className="min-w-0 font-semibold underline-offset-4 [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline"
          >
            {project.name}
          </Link>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <KindChip kind={kindOf(project)}>{project.isInbox ? t('inboxIs') : t(`kindIn.${project.kind}`, { area: project.area.name })}</KindChip>
          {project.labels.map((label) => <LabelLink key={label.id} label={label} />)}
        </p>
      </div>
      <div>
        <Progress project={project} />
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-soft"><WorkFacts project={project} /></p>
      </div>
    </div>
  );
}
