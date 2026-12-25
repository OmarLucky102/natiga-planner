import { type RequestOf, type Task, zUpdateTask } from '@life/contract';
import { useEffect, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { ApiFailure } from '@/lib/api';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';
import { useChangeTask } from './useChangeTask';

/** Without typing. Closing the page can still save only while the sign-in is fresh, so a long note must not wait for that. */
const SAVED_AFTER = 30_000;

interface SavedFieldOptions {
  task: Task;
  /** The saved value, as the control shows it. */
  stored: string;
  toChange: (text: string) => RequestOf<'updateTask'>['body'];
  /** What to say when the contract refuses the value. */
  wrong: string;
}

/**
 * A field that saves on its own when it is left or rests for a while, or when the page is hidden, closed or reloaded. What was typed stays
 * in the control until the server has it; if the person has gone to another screen by then, a message says that it was
 * not saved.
 */
export function useSavedField({ task, stored, toChange, wrong }: SavedFieldOptions) {
  const { t } = useText('task');
  const toast = useToast();
  const { mutateAsync } = useChangeTask(task.id);
  const [draft, setDraft] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<{ text: string; canRetry: boolean }>();
  const sending = useRef<string>(undefined);
  const onScreen = useRef(true);

  const isValid = (text: string) => zUpdateTask.safeParse(toChange(text)).success;

  function refuse(text: string, canRetry: boolean) {
    if (onScreen.current) setProblem({ text, canRetry });
    else toast({ text: `${t('notSavedAfterLeaving', { title: task.title })} ${text}` });
  }

  async function save(value: string) {
    const text = value.trim();
    if (text === sending.current) return;
    if (text === stored && sending.current === undefined) {
      setDraft(undefined);
      setProblem(undefined);
      return;
    }
    if (!isValid(text)) {
      refuse(wrong, false);
      return;
    }
    sending.current = text;
    setProblem(undefined);
    try {
      await mutateAsync({ params: { id: task.id }, body: toChange(text) });
      // Unless it was edited again in the meantime.
      setDraft((now) => (now?.trim() === text ? undefined : now));
      setSaved(true);
    } catch (failure) {
      const invalid = failure instanceof ApiFailure && failure.code === 'VALIDATION';
      const deleted = failure instanceof ApiFailure && failure.code === 'NOT_FOUND';
      if (onScreen.current || !deleted) refuse(invalid ? wrong : errorText(failure), !invalid);
    }
    if (sending.current === text) sending.current = undefined;
  }

  const commit = () => {
    if (draft !== undefined) void save(draft);
  };

  // The Back button can take the screen away without the field being left first, and so can closing the page.
  const latestCommit = useRef(commit);
  useEffect(() => {
    latestCommit.current = commit;
  });
  useEffect(() => {
    onScreen.current = true;
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') latestCommit.current();
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      onScreen.current = false;
      latestCommit.current();
    };
  }, []);

  useEffect(() => {
    if (draft === undefined) return;
    const timer = setTimeout(() => latestCommit.current(), SAVED_AFTER);
    return () => clearTimeout(timer);
  }, [draft]);

  // Any other draft is saved on the way out. These may be lost, so the browser asks first.
  useEffect(() => {
    if (draft === undefined) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (problem || sending.current !== undefined || !isValid(draft.trim())) event.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  });

  function change(value: string) {
    setDraft(value);
    setSaved(false);
    setProblem(undefined);
  }

  return {
    value: draft ?? stored,
    saved: saved && draft === undefined,
    error: problem?.text,
    retry: problem?.canRetry ? commit : undefined,
    change,
    commit,
    /** For a control where choosing is the whole edit. */
    choose: (value: string) => {
      change(value);
      void save(value);
    },
  };
}

export type SavedField = ReturnType<typeof useSavedField>;
