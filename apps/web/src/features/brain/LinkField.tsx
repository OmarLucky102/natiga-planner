import { ideaName, type IdeaLink, type IdeaTarget, MAX_LINKS_OF_IDEA } from '@life/contract';
import clsx from 'clsx';
import { Link2, X } from 'lucide-react';
import { type ComponentProps, type KeyboardEvent, type ReactNode, type RefObject, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { pathOf } from './dots';

const PAUSE_MS = 200;
const SHOWN = 8;

/** What is being looked for: the words between `[[` and the cursor, on one line. An Arabic keyboard can write the same key as `]]`. */
function asked(text: string, cursor: number): { start: number; words: string } | undefined {
  const found = /(?:\[\[|\]\])([^[\]\n]*)$/.exec(text.slice(0, cursor));
  return found ? { start: found.index, words: found[1]! } : undefined;
}

const same = (one: IdeaTarget, other: IdeaTarget) => one.kind === other.kind && one.id === other.id;

interface LinkFieldProps extends Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onWrite: (text: string) => void;
  links: IdeaLink[];
  onLinks: (links: IdeaLink[]) => void;
  /** The idea itself, which cannot link to itself. */
  self?: string;
  /** Beside the button that links. */
  children?: ReactNode;
}

/**
 * Text in which `[[` and a few letters link to an idea, a task or a project. The name goes into the sentence as plain
 * words; the link itself stands below the text, so it holds when what it leads to gets another name.
 */
export function LinkField({ field, value, onWrite, links, onLinks, self, children, className, onKeyDown, onBlur, ...rest }: LinkFieldProps) {
  const { t } = useText('brain');
  const id = useId();
  const [cursor, setCursor] = useState(0);
  const [closed, setClosed] = useState(true);
  const [at, setAt] = useState(0);
  const question = closed ? undefined : asked(value, cursor);
  const words = question?.words.trim() ?? '';
  const q = useSettled(words);
  const query = useApi('search', { query: { q } }, { enabled: question !== undefined && q !== '' });
  const fresh = q === words && !query.isPlaceholderData;
  const found = query.data;
  const choices: IdeaLink[] = question && words && found
    ? [
        ...found.projects.map(({ project }) => ({ kind: 'project' as const, id: project.id, name: project.name })),
        ...found.ideas.map((idea) => ({ kind: 'idea' as const, id: idea.id, name: ideaName(idea.text) })),
        ...found.tasks.map(({ task }) => ({ kind: 'task' as const, id: task.id, name: task.title })),
      ].filter((each) => each.id !== self && !links.some((link) => same(link, each))).slice(0, SHOWN)
    : [];
  const active = Math.min(at, choices.length - 1);

  function put(text: string, place: number) {
    onWrite(text);
    setCursor(place);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(place, place);
    });
  }

  function choose(link: IdeaLink) {
    if (!question) return;
    const name = `${link.name} `;
    setClosed(true);
    onLinks([...links, link]);
    put(value.slice(0, question.start) + name + value.slice(cursor).replace(/^\]{1,2}/, '').replace(/^ /, ''), question.start + name.length);
  }

  /** The same as writing `[[`, which is far away on the keyboard of a phone. */
  function ask() {
    const place = field.current?.selectionStart ?? value.length;
    const before = value.slice(0, place);
    const opening = before === '' || /\s$/.test(before) ? '[[' : ' [[';
    setClosed(false);
    setAt(0);
    put(before + opening + value.slice(place), place + opening.length);
  }

  function press(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (question && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setClosed(true);
      return;
    }
    if (question && choices.length > 0 && !event.nativeEvent.isComposing) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setAt((active + (event.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length);
        return;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && choices[active]) {
        event.preventDefault();
        choose(choices[active]);
        return;
      }
    }
    onKeyDown?.(event);
  }

  return (
    <div>
      <textarea
        ref={field}
        dir="auto"
        value={value}
        role="combobox"
        aria-multiline
        aria-autocomplete="list"
        aria-expanded={choices.length > 0}
        aria-controls={`${id}-choices`}
        aria-activedescendant={choices.length > 0 ? `${id}-${active}` : undefined}
        onChange={(event) => {
          // Two brackets open the list, and it stays until something is chosen or Escape closes it.
          if (asked(event.target.value, event.target.selectionStart) && !asked(value, cursor)) setClosed(false);
          setAt(0);
          setCursor(event.target.selectionStart);
          onWrite(event.target.value);
        }}
        onSelect={(event) => setCursor(event.currentTarget.selectionStart)}
        onKeyDown={press}
        onBlur={onBlur}
        className={clsx(
          'block field-sizing-content w-full resize-none rounded-control border border-line-strong bg-sheet px-3 py-2 font-hand text-base leading-8 text-ink placeholder:font-sans placeholder:text-[0.9375rem] placeholder:text-soft',
          className,
        )}
        {...rest}
      />
      {question && (
        <div className="mt-1 rounded-control border border-line-strong bg-sheet py-1 shadow-menu">
          <ul id={`${id}-choices`} role="listbox" aria-label={t('linkChoices')}>
            {choices.map((link, index) => (
              <li
                key={`${link.kind} ${link.id}`}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                // Pressing must not take the focus, and with it the cursor, out of the text.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(link)}
                onPointerMove={() => setAt(index)}
                className={clsx('flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm md:min-h-9', index === active && 'bg-sunk')}
              >
                <bdi className="min-w-0 flex-1 truncate">{link.name}</bdi>
                <span className="shrink-0 text-soft">{t(`oneKind.${link.kind}`)}</span>
              </li>
            ))}
          </ul>
          {choices.length === 0 && (
            <p role="status" className="px-3 py-2 text-sm text-soft">
              {words === '' ? t('linkHint') : query.error ? errorText(query.error) : fresh ? t('linkNothing') : t('common:loading')}
            </p>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" icon={Link2} disabled={links.length >= MAX_LINKS_OF_IDEA} onPointerDown={(event) => event.preventDefault()} onClick={ask}>{t('link')}</Button>
        <LinkChips links={links} onRemove={(gone) => onLinks(links.filter((link) => !same(link, gone)))} />
        {children}
      </div>
    </div>
  );
}

/** The value once it has not changed for a moment. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface LinkChipsProps {
  links: IdeaLink[];
  onRemove?: (link: IdeaLink) => void;
}

/** What an idea is linked to: each leads there, and can be let go where the idea is edited. */
export function LinkChips({ links, onRemove }: LinkChipsProps) {
  const { t } = useText('brain');
  return links.map((link) => (
    <span key={`${link.kind} ${link.id}`} className="inline-flex max-w-full min-w-0 items-center rounded-control border border-line bg-sunk text-sm">
      <Link to={pathOf(link)} className="inline-flex min-h-11 min-w-0 items-center gap-1.5 px-2.5 text-pen underline-offset-4 hover:underline md:min-h-8">
        <span className="sr-only">{t(`oneKind.${link.kind}`)}: </span>
        <bdi className="truncate">{link.name}</bdi>
      </Link>
      {onRemove && (
        <button
          type="button"
          aria-label={t('unlink', { name: link.name })}
          title={t('unlink', { name: link.name })}
          onClick={() => onRemove(link)}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-soft hover:text-ink md:size-8"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </span>
  ));
}
