import { type Label, localDate, type Project } from '@life/contract';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useMe, useToday } from '@/app/session';
import { useText } from '@/i18n';
import { KindChip, kindOf, LabelLink } from '@/labels/LabelChip';
import { LabelMenu } from '@/labels/LabelMenu';
import { useAction } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { errorText } from '@/ui/errorText';
import { AreaSquare } from '@/ui/ProjectMark';
import { useToast } from '@/ui/Toasts';
import { Progress } from './Progress';
import { WorkFacts } from './WorkFacts';

/** What a project is and how far it has come. */
export function ProjectFacts({ project }: { project: Project }) {
  const { t } = useText('projects');
  const { area, kind, isInbox, status, url, note } = project;
  return (
    <div className="grid gap-x-10 gap-y-4 px-3 py-4 sm:px-4 md:grid-cols-2">
      <div className="grid min-w-0 content-start gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <AreaSquare color={area.color} />
          <KindChip kind={kindOf(project)}>{t(`kindIn.${kind}`, { area: area.name })}</KindChip>
          <ProjectLabels project={project} />
        </div>
        {isInbox && <p className="text-sm text-soft">{t('inboxIs')}</p>}
        {status === 'paused' && <p className="font-semibold">{t('isPaused')}</p>}
        <Dates project={project} />
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 justify-self-start underline underline-offset-4 md:min-h-0"
          >
            <ExternalLink aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />{t('openLink')}
          </a>
        )}
        {note && <p dir="auto" className="max-w-prose whitespace-pre-line [overflow-wrap:anywhere]">{note}</p>}
      </div>
      <div className="min-w-0">
        <Progress project={project} />
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-soft"><WorkFacts project={project} /></p>
      </div>
    </div>
  );
}

function ProjectLabels({ project }: { project: Project }) {
  const toast = useToast();
  const update = useAction('updateProject', { scope: { id: 'projectLabels' }, onError: (failure) => toast({ text: errorText(failure) }) });
  /** What was just chosen, until the server has it. */
  const [chosen, setChosen] = useState<Label[]>();
  const labels = chosen ?? project.labels;

  function change(next: Label[]) {
    setChosen(next);
    const settle = () => setChosen((now) => (now === next ? undefined : now));
    update.mutateAsync({ params: { id: project.id }, body: { labelIds: next.map(({ id }) => id) } }).then(settle, settle);
  }

  return (
    <>
      {labels.map((label) => <LabelLink key={label.id} label={label} />)}
      <LabelMenu title={project.name} labels={labels} onChange={change} />
    </>
  );
}

function Dates({ project: { status, startDate, dueDate, completedAt } }: { project: Project }) {
  const { t } = useText('projects');
  const { timeZone } = useMe();
  const today = useToday();
  const dayName = useDayName();
  const late = status === 'active' && dueDate !== null && dueDate < today;
  return (
    <div className="flex flex-wrap gap-x-4 text-sm text-soft empty:hidden">
      {completedAt && <span className="text-green">{t('finishedOn', { day: dayName(localDate(Date.parse(completedAt), timeZone)) })}</span>}
      {startDate && <span>{t(startDate > today ? 'starts' : 'started', { day: dayName(startDate) })}</span>}
      {dueDate && status !== 'done' && (
        <span className={late ? 'text-red' : undefined}>{t(late ? 'late' : 'due', { day: dayName(dueDate) })}</span>
      )}
    </div>
  );
}
