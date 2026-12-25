import type { AreaColor, ProjectRef } from '@life/contract';
import clsx from 'clsx';
import { Link } from 'react-router';

/** The small square of an area's color. Always beside a name, because a color alone says nothing to some people. */
export function AreaSquare({ color }: { color: AreaColor }) {
  return <span aria-hidden className="inline-block size-2.5 shrink-0" style={{ background: `var(--area-${color})` }} />;
}

/** A project or course: its area's color and its name, linking to its page. */
export function ProjectMark({ project, className }: { project: Pick<ProjectRef, 'id' | 'name' | 'color'>; className?: string }) {
  return (
    <span className={clsx('inline-flex max-w-full min-w-0 items-center gap-1.5', className)}>
      <AreaSquare color={project.color} />
      <Link to={`/projects/${project.id}`} dir="auto" className="-my-2 min-w-0 py-2 [overflow-wrap:anywhere] underline-offset-4 hover:underline">{project.name}</Link>
    </span>
  );
}
