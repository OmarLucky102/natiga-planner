import type { Found } from '@life/contract';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { IdeaList } from '@/features/brain/IdeaList';
import { InSteps } from '@/features/projects/InSteps';
import { ProjectRow } from '@/features/projects/ProjectList';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { TaskRow } from '@/tasks/TaskRow';
import { EmptyNote } from '@/ui/EmptyNote';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Input } from '@/ui/Field';
import { PageTitle } from '@/ui/PageTitle';
import { Placeholder } from '@/ui/Placeholder';
import { Sheet, SheetPart } from '@/ui/Sheet';

/** Long enough that a word is not looked for letter by letter. */
const PAUSE_MS = 250;

/** Tasks, projects and courses by words in them. What is looked for is in the address, so Back returns to it. */
export default function SearchPage() {
  const { t } = useText('search');
  const { q, text, setText, searchNow } = useSearchAddress();
  const query = useApi('search', { query: { q } }, { enabled: q !== '' });
  // Without words there is nothing to show, not even what was found before.
  const found = q === '' ? undefined : query.data;
  // While the next words are looked for, what the ones before found stays as it is.
  const [foundFor, setFoundFor] = useState(q);
  if (query.data && !query.isPlaceholderData && foundFor !== q) setFoundFor(q);

  return (
    <>
      <PageTitle title={t('title')} />
      <Sheet>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            searchNow();
          }}
          className="px-3 py-3 sm:px-4"
        >
          <Field label={t('field')} hint={q === '' ? t('hint') : undefined}>
            <Input
              type="search"
              // Coming back to what was found, the keyboard of a phone would only cover it.
              autoFocus={q === ''}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={100}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <p role="status" className="text-sm text-soft not-empty:pt-2">
            {found && !query.isPlaceholderData && count(found) > 0 && (found.more ? t('more') : t('found', { count: count(found) }))}
          </p>
        </form>
        {q !== '' && query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
        {q !== '' && !found && !query.error && <Placeholder />}
        {found && !query.error && count(found) === 0 && !query.isPlaceholderData && <EmptyNote>{t('nothing', { q })}</EmptyNote>}
        {/* Other words are another list, which starts from its first step again. */}
        {found && !query.error && <Results key={foundFor} found={found} />}
      </Sheet>
    </>
  );
}

const count = ({ projects, tasks, ideas }: Found) => projects.length + tasks.length + ideas.length;

/** The words in the address, and the field that changes them a moment after the last key. */
function useSearchAddress() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim().slice(0, 100);
  const [text, setText] = useState(q);
  const written = useRef(q);

  function write(next: string) {
    if (next === written.current) return;
    written.current = next;
    setParams(next ? { q: next } : {}, { replace: true, preventScrollReset: true });
  }
  const latest = useRef(write);
  useEffect(() => { latest.current = write; });

  useEffect(() => {
    const timer = setTimeout(() => latest.current(text.trim()), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Emptied from outside: the magnifier in the header was pressed again.
  useEffect(() => {
    if (q !== '' || written.current === '') return;
    written.current = '';
    setText('');
  }, [q]);

  return { q, text, setText, searchNow: () => write(text.trim()) };
}

function Results({ found: { projects, tasks, ideas } }: { found: Found }) {
  const { t } = useText('search');
  const parts = [
    { name: 'open', found: tasks.filter(({ task }) => task.status !== 'done') },
    { name: 'done', found: tasks.filter(({ task }) => task.status === 'done') },
  ];
  return (
    <>
      {projects.length > 0 && (
        <SheetPart title={t('projects')}>
          <ul aria-label={t('projects')} className="divide-y divide-dashed divide-line">
            {projects.map(({ project, excerpt }) => (
              <li key={project.id}>
                <ProjectRow project={project} />
                <Excerpt text={excerpt} className="px-3 sm:px-4" />
              </li>
            ))}
          </ul>
        </SheetPart>
      )}
      {ideas.length > 0 && <SheetPart title={t('ideas')}><IdeaList ideas={ideas} /></SheetPart>}
      {parts.map(({ name, found }) => found.length > 0 && (
        <SheetPart key={name} title={t(name)}>
          <InSteps items={found}>
            {(shown) => (
              <ul aria-label={t(name)} className="divide-y divide-dashed divide-line">
                {shown.map(({ task, excerpt }) => (
                  <li key={task.id}>
                    <TaskRow task={task} showDay />
                    <Excerpt text={excerpt} className="ps-12 pe-3 sm:pe-4" />
                  </li>
                ))}
              </ul>
            )}
          </InSteps>
        </SheetPart>
      ))}
    </>
  );
}

/** Why something was found whose name does not say it. */
function Excerpt({ text, className }: { text: string | null; className: string }) {
  const { t } = useText('search');
  if (text === null) return null;
  return <p className={`${className} pb-2.5 text-sm text-soft [overflow-wrap:anywhere]`}>{t('inNote')} <bdi>{text}</bdi></p>;
}
