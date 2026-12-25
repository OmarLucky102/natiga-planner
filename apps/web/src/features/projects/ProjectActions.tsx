import type { Project, ProjectStatus, Task } from '@life/contract';
import { EllipsisVertical, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useToday } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { errorText } from '@/ui/errorText';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { useToast } from '@/ui/Toasts';
import { ProjectDialog } from './ProjectDialog';

type Asking = 'edit' | 'delete' | 'paused' | 'done';

/** `openTasks` is missing while they are loading. */
export function ProjectActions({ project, openTasks }: { project: Project; openTasks?: Task[] }) {
  const { t } = useText('projects');
  const today = useToday();
  const toast = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<Asking>();
  const asker = useRef<HTMLButtonElement>(null);
  const { id, name, status, isInbox } = project;
  const close = () => setAsking(undefined);
  const onError = (failure: unknown) => toast({ text: errorText(failure) });

  const updating = useAction('updateProject', {
    onSuccess: (updated) => {
      close();
      // The button that finished it is about to go away.
      if (updated.status === 'done') asker.current?.focus();
    },
    onError,
  });
  const deleting = useAction('deleteProject', {
    onSuccess: () => {
      toast({ text: t('deleted', { name }) });
      void navigate('/projects', { replace: true });
    },
    onError,
  });
  const become = (next: ProjectStatus) => updating.mutate({ params: { id }, body: { status: next } });

  /** Tasks planned from today on lose their day. When it is not known whether there are any, ask as well. */
  function putAside(next: 'paused' | 'done') {
    const losesPlan = !openTasks || openTasks.some(({ plannedDate }) => plannedDate !== null && plannedDate >= today);
    if (losesPlan) setAsking(next);
    else become(next);
  }

  const edit = <Button ref={isInbox ? asker : undefined} icon={Pencil} onClick={() => setAsking('edit')}>{t('common:edit')}</Button>;
  const consequences = [t('putAside'), ...(openTasks?.some((task) => task.runningSince) ? [t('stopsRunning')] : [])].join(' ');

  return (
    <>
      {isInbox ? edit : (
        <>
          <Button
            look={status === 'active' ? 'quiet' : 'primary'}
            busy={updating.isPending}
            onClick={() => (status === 'active' ? putAside('paused') : become('active'))}
          >
            {t(status === 'active' ? 'pause' : 'resume')}
          </Button>
          {status !== 'done' && <Button busy={updating.isPending} onClick={() => putAside('done')}>{t('finish')}</Button>}
          <Menu trigger={<IconButton ref={asker} icon={EllipsisVertical} label={t('menu', { name })} />}>
            <MenuItem onSelect={() => setAsking('edit')}>{t('common:edit')}</MenuItem>
            <MenuItem onSelect={() => setAsking('delete')}>{t('common:delete')}</MenuItem>
          </Menu>
        </>
      )}
      {asking === 'edit' && <ProjectDialog project={project} onClose={close} returnFocus={asker} />}
      {(asking === 'paused' || asking === 'done') && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t(asking === 'paused' ? 'pauseTitle' : 'finishTitle', { name })}
          text={consequences}
          confirmLabel={t(asking === 'paused' ? 'pause' : 'finish')}
          look="primary"
          busy={updating.isPending}
          onConfirm={() => become(asking)}
          returnFocus={asking === 'done' ? asker : undefined}
        />
      )}
      {asking === 'delete' && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t('deleteTitle', { name })}
          text={t('deleteText')}
          confirmLabel={t('common:delete')}
          busy={deleting.isPending}
          onConfirm={() => deleting.mutate({ params: { id } })}
          returnFocus={asker}
        />
      )}
    </>
  );
}
