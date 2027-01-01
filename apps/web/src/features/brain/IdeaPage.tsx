import { type Idea, ideaName, type IdeaLink, zId, zUpdateIdea } from '@life/contract';
import { Trash2, Waypoints } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { useDayName } from '@/tasks/useDayName';
import { Button, buttonStyle } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { errorText } from '@/ui/errorText';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';
import { useSavedText } from '@/ui/useSavedText';
import { brainPath, pathOf } from './dots';
import { LinkChips, LinkField } from './LinkField';

export default function IdeaPage() {
  const { id = '' } = useParams();
  // Keyed: what was written in one idea must never be saved to another.
  return zId.safeParse(id).success ? <OneIdea key={id} id={id} /> : <NotFoundPage />;
}

function OneIdea({ id }: { id: string }) {
  const { t } = useText('brain');
  const { data: idea, error, isFetching, refetch } = useApi('getIdea', { params: { id } });
  const [deleted, setDeleted] = useState(false);
  if (error?.code === 'NOT_FOUND' && !deleted) return <NotFoundPage />;
  return (
    <>
      <PageTitle title={idea ? ideaName(idea.text) : t('idea')}>
        <Link to={brainPath({ kind: 'idea', id })} className={buttonStyle('quiet', 'sm')}><Waypoints aria-hidden className="size-4" />{t('showInBrain')}</Link>
      </PageTitle>
      <Sheet>
        {error && !deleted && <ErrorNote failure={error} onRetry={() => void refetch()} busy={isFetching} />}
        {!idea && !error && <Placeholder />}
        {idea && <Write idea={idea} />}
        {idea && idea.linkedFrom.length > 0 && (
          <SheetPart title={t('linkedFrom')}>
            <div className="flex flex-wrap gap-2 px-3 pb-3 sm:px-4"><LinkChips links={idea.linkedFrom} /></div>
          </SheetPart>
        )}
        {idea && <Delete idea={idea} onDeleted={() => setDeleted(true)} />}
      </Sheet>
    </>
  );
}

function Write({ idea }: { idea: Idea }) {
  const { t } = useText('brain');
  const toast = useToast();
  const dayName = useDayName();
  const field = useRef<HTMLTextAreaElement>(null);
  const { mutateAsync } = useAction('updateIdea', { scope: { id: `idea ${idea.id}` } });
  const params = { id: idea.id };
  const text = useSavedText({
    stored: idea.text,
    isValid: (value) => zUpdateIdea.safeParse({ text: value }).success,
    send: (value) => mutateAsync({ params, body: { text: value } }),
    wrong: t('tooLong'),
    lost: t('lost'),
  });
  // Shown at once, until the server has answered.
  const [chosen, setChosen] = useState<IdeaLink[]>();

  async function link(links: IdeaLink[]) {
    setChosen(links);
    try {
      await mutateAsync({ params, body: { links: links.map(({ kind, id }) => ({ kind, id })) } });
    } catch (failure) {
      toast({ text: `${t('notLinked')} ${errorText(failure)}` });
    }
    setChosen((now) => (now === links ? undefined : now));
  }

  return (
    <div className="px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1 text-sm text-soft">
        <Link to={pathOf({ kind: 'day', id: idea.date })} className="underline underline-offset-4">{t('writtenOn', { day: dayName(idea.date) })}</Link>
        <p role="status">{text.saved && t('saved')}</p>
      </div>
      <LinkField
        field={field}
        value={text.value}
        onWrite={text.change}
        onBlur={text.commit}
        links={chosen ?? idea.links}
        onLinks={(links) => void link(links)}
        self={idea.id}
        aria-label={t('text')}
        aria-invalid={text.error ? true : undefined}
        rows={4}
      />
      {text.error && <p role="alert" className="pt-2 text-sm font-medium">{text.value.trim() === '' ? t('empty') : text.error}</p>}
      {text.retry && <Button size="sm" className="mt-2" onClick={text.retry}>{t('common:retry')}</Button>}
    </div>
  );
}

function Delete({ idea, onDeleted }: { idea: Idea; onDeleted: () => void }) {
  const { t } = useText('brain');
  const toast = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const removing = useAction('deleteIdea', {
    onSuccess: () => {
      onDeleted();
      setAsking(false);
      if (window.history.state?.idx > 0) void navigate(-1);
      else void navigate(brainPath(), { replace: true });
    },
    onError: (failure) => toast({ text: errorText(failure) }),
  });
  return (
    <div className="px-3 py-3 sm:px-4">
      <Button icon={Trash2} onClick={() => setAsking(true)}>{t('delete')}</Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('deleteTitle')}
        text={t('deleteText')}
        confirmLabel={t('common:delete')}
        onConfirm={() => removing.mutate({ params: { id: idea.id } })}
        busy={removing.isPending}
      />
    </div>
  );
}
