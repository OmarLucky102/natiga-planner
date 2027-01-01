import { type Brain, type BrainDot, zLocalDate } from '@life/contract';
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { buttonStyle } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { Input } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { Views } from '@/ui/Views';
import { AddIdea } from './AddIdea';
import { BrainMap } from './BrainMap';
import { DotMark } from './DotMark';
import { DOT_KINDS, type DotKind, keyOf, pathOf, useDotName } from './dots';
import { IdeaList } from './IdeaList';

/** Everything as one net of dots, and the ideas that link it. The chosen dot is in the address: `?at=idea:…`, `?at=day:2027-01-05`. */
export default function BrainPage() {
  const { t } = useText('brain');
  const brain = useApi('brain');
  const ideas = useApi('listIdeas', {});
  return (
    <>
      <PageTitle title={t('title')}>
        <Views label={t('views')} views={[{ name: t('view.year'), to: '/year', current: false }, { name: t('view.brain'), to: '/year/brain', current: true }]} />
      </PageTitle>
      <Sheet>
        <AddIdea />
        {brain.error && <ErrorNote failure={brain.error} onRetry={() => void brain.refetch()} busy={brain.isFetching} />}
        {!brain.data && !brain.error && <Placeholder lines={6} />}
        {brain.data && (brain.data.dots.length === 0 ? <EmptyNote>{t('mapEmpty')}</EmptyNote> : <Net brain={brain.data} />)}
        <SheetPart title={t('ideas')}>
          {ideas.error && <ErrorNote failure={ideas.error} onRetry={() => void ideas.refetch()} busy={ideas.isFetching} />}
          {!ideas.data && !ideas.error && <Placeholder />}
          {ideas.data?.ideas.length === 0 && <EmptyNote>{t('noIdeas')}</EmptyNote>}
          {ideas.data && ideas.data.ideas.length > 0 && <IdeaList ideas={ideas.data.ideas} />}
          {ideas.data?.more && <p className="border-t border-dashed border-line px-3 py-3 text-sm text-soft sm:px-4">{t('moreIdeas', { count: ideas.data.ideas.length })}</p>}
        </SheetPart>
      </Sheet>
    </>
  );
}

function Net({ brain }: { brain: Brain }) {
  const { t } = useText('brain');
  const [address, setAddress] = useSearchParams();
  const [hidden, setHidden] = useState<Set<DotKind>>(new Set());
  const kinds = DOT_KINDS.filter((kind) => brain.dots.some((dot) => dot.kind === kind));

  const byKey = useMemo(() => new Map(brain.dots.map((dot) => [keyOf(dot), dot])), [brain]);
  const near = useMemo(() => {
    const all = new Map<string, string[]>([...byKey.keys()].map((key) => [key, []]));
    for (const [a, b] of brain.links) {
      const [one, other] = [keyOf(brain.dots[a]!), keyOf(brain.dots[b]!)];
      all.get(one)?.push(other);
      all.get(other)?.push(one);
    }
    return all;
  }, [brain, byKey]);

  const asked = address.get('at') ?? undefined;
  const date = zLocalDate.safeParse(asked?.startsWith('day:') ? asked.slice(4) : undefined).data;
  // A day is more than its own dot: everything that was worked on in it.
  const day = useApi('day', { params: { date: date ?? '2000-01-01' } }, { enabled: date !== undefined });
  const worked = date !== undefined && day.data?.date === date ? day.data.groups : undefined;
  const chosen = asked !== undefined && (byKey.has(asked) || date !== undefined) ? asked : undefined;
  const linked = useMemo(() => {
    if (chosen === undefined) return [];
    const ofDay = (worked ?? []).flatMap(({ project, tasks }) => [`${project.kind}:${project.id}`, ...tasks.map(({ id }) => `task:${id}`)]);
    return [...new Set([...(near.get(chosen) ?? []), ...ofDay])].filter((key) => byKey.has(key));
  }, [chosen, near, worked, byKey]);
  const lit = useMemo(() => (chosen === undefined ? undefined : new Set([chosen, ...linked])), [chosen, linked]);

  const choose = (key: string | undefined) => setAddress(key === undefined ? {} : { at: key }, { replace: true, preventScrollReset: true });
  const dot: BrainDot | undefined = chosen === undefined ? undefined : byKey.get(chosen) ?? { kind: 'day', id: date!, name: date!, color: null, done: false };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3 sm:px-4">
        <Find dots={brain.dots} onChoose={choose} />
        <div role="group" aria-label={t('kinds')} className="flex flex-wrap gap-1">
          {kinds.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={!hidden.has(kind)}
              onClick={() => setHidden((now) => {
                const next = new Set(now);
                if (!next.delete(kind)) next.add(kind);
                return next;
              })}
              className="inline-flex h-11 items-center gap-1.5 rounded-control px-2 text-sm hover:bg-sunk aria-[pressed=false]:text-soft aria-[pressed=false]:line-through aria-[pressed=false]:opacity-60 md:h-9"
            >
              <DotMark kind={kind} />{t(`kind.${kind}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem]">
        <BrainMap brain={brain} hidden={hidden} chosen={chosen} lit={lit} onChoose={choose} />
        <div className="border-t border-line lg:max-h-[62svh] lg:overflow-y-auto lg:border-s lg:border-t-0">
          {dot ? (
            <About dot={dot} linked={linked.flatMap((key) => byKey.get(key) ?? [])} loading={date !== undefined && !worked && !day.error} onChoose={choose} />
          ) : (
            <p className="px-4 py-4 text-sm text-soft">{t('choose')}</p>
          )}
        </div>
      </div>
      {brain.more && <p className="border-t border-line px-3 py-2 text-sm text-soft sm:px-4">{t('mapMore')}</p>}
    </div>
  );
}

const SHOWN = 30;

/** The chosen dot: what it is, the way to it, and what it is linked to, each of which can be chosen next. */
function About({ dot, linked, loading, onChoose }: { dot: BrainDot; linked: BrainDot[]; loading: boolean; onChoose: (key: string | undefined) => void }) {
  const { t } = useText('brain');
  const nameOf = useDotName();
  const sorted = linked.toSorted((a, b) => DOT_KINDS.indexOf(a.kind) - DOT_KINDS.indexOf(b.kind));
  return (
    <section aria-label={nameOf(dot)} className="px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm text-soft"><DotMark kind={dot.kind} color={dot.color} done={dot.done} />{t(`oneKind.${dot.kind}`)}</p>
          <h2 className="text-lg leading-snug font-semibold [overflow-wrap:anywhere]"><bdi>{nameOf(dot)}</bdi></h2>
        </div>
        <IconButton icon={X} label={t('common:close')} onClick={() => onChoose(undefined)} />
      </div>
      <Link to={pathOf(dot)} className={`${buttonStyle('pen', 'sm')} mt-2`}>{t('open')}</Link>
      {linked.length === 0 && !loading && <p className="pt-3 text-sm text-soft">{t(dot.kind === 'day' ? 'dayNothing' : 'alone')}</p>}
      {linked.length > 0 && (
        <>
          <h3 className="pt-3 text-sm font-semibold text-soft">{t('linkedTo')}</h3>
          <DotList label={t('linkedTo')} dots={sorted.slice(0, SHOWN)} onChoose={onChoose} />
          {sorted.length > SHOWN && <p className="text-sm text-soft">{t('othersLinked', { count: sorted.length - SHOWN })}</p>}
        </>
      )}
    </section>
  );
}

function DotList({ label, dots, onChoose }: { label: string; dots: BrainDot[]; onChoose: (key: string) => void }) {
  const { t } = useText('brain');
  const nameOf = useDotName();
  return (
    <ul aria-label={label}>
      {dots.map((dot) => (
        <li key={keyOf(dot)}>
          <button type="button" onClick={() => onChoose(keyOf(dot))} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-control px-2 text-start text-sm hover:bg-sunk md:min-h-9">
            <DotMark kind={dot.kind} color={dot.color} done={dot.done} />
            <span className="sr-only">{t(`oneKind.${dot.kind}`)}: </span>
            <bdi className="min-w-0 truncate">{nameOf(dot)}</bdi>
          </button>
        </li>
      ))}
    </ul>
  );
}

const FOUND = 8;

function Find({ dots, onChoose }: { dots: BrainDot[]; onChoose: (key: string) => void }) {
  const { t } = useText('brain');
  const nameOf = useDotName();
  const [text, setText] = useState('');
  const words = text.trim().toLowerCase();
  const found = words ? dots.filter((dot) => nameOf(dot).toLowerCase().includes(words)).slice(0, FOUND) : [];
  const choose = (key: string) => {
    setText('');
    onChoose(key);
  };
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (found[0]) choose(keyOf(found[0]));
      }}
      className="relative min-w-0 flex-1 basis-52 sm:max-w-64"
    >
      <Input type="search" aria-label={t('find')} placeholder={t('find')} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setText(''); }} className="md:h-9" />
      {words && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-control border border-line-strong bg-sheet px-3 py-1 shadow-menu">
          {found.length > 0 ? <DotList label={t('found')} dots={found} onChoose={choose} /> : <p role="status" className="py-2 text-sm text-soft">{t('findNothing')}</p>}
        </div>
      )}
    </form>
  );
}
