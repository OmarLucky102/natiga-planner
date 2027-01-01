import { type IdeaLink, zCreateIdea } from '@life/contract';
import { Plus } from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';
import { LinkField } from './LinkField';

/** Where an idea is written down. `about` is linked from the start: the task or project it stands beside. */
export function AddIdea({ about }: { about?: IdeaLink }) {
  const { t } = useText('brain');
  const toast = useToast();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const first = about ? [about] : [];
  const [text, setText] = useState('');
  const [links, setLinks] = useState(first);
  const [wrong, setWrong] = useState<string>();

  const adding = useAction('createIdea', {
    onSuccess: () => {
      setText('');
      setLinks(first);
    },
    onError: (failure) => {
      if (field.current) setWrong(`${t('lost')} ${errorText(failure)}`);
      else toast({ text: `${t('lost')} ${errorText(failure)}` });
    },
  });

  function save() {
    if (adding.isPending) return;
    const body = { text: text.trim(), links: links.map(({ kind, id: target }) => ({ kind, id: target })) };
    if (!zCreateIdea.safeParse(body).success) {
      setWrong(t(body.text === '' ? 'empty' : 'tooLong'));
      field.current?.focus();
      return;
    }
    setWrong(undefined);
    adding.mutate({ body });
  }

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save();
      }}
      className="px-3 py-3 sm:px-4"
    >
      <LinkField
        field={field}
        value={text}
        onWrite={(next) => {
          setText(next);
          setWrong(undefined);
        }}
        links={links}
        onLinks={setLinks}
        // What is on its way to the server must not be written over.
        readOnly={adding.isPending}
        aria-label={t('write')}
        aria-invalid={wrong ? true : undefined}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        placeholder={t('placeholder')}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          save();
        }}
      >
        <Button type="submit" look="primary" size="sm" icon={Plus} busy={adding.isPending} className="ms-auto">{t('save')}</Button>
      </LinkField>
      {wrong && <p id={`${id}-wrong`} role="alert" className="pt-2 text-sm font-medium">{wrong}</p>}
      <p role="status" className="sr-only">{adding.isSuccess && text === '' && t('saved')}</p>
    </form>
  );
}
