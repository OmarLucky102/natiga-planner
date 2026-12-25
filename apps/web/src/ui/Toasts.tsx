import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useText } from '@/i18n';

interface ToastContent {
  text: string;
  /** Usually Undo. The toast goes away once it is pressed. */
  action?: { label: string; run: () => void };
}
type Toast = ToastContent & { id: number };

const SHOWN_FOR = 6_000;
/** Time to reach the action, also by keyboard. */
const WITH_ACTION_FOR = 20_000;
const AT_MOST = 3;

const ToastContext = createContext<(toast: ToastContent) => void>(() => {
  throw new Error('useToast needs ToastProvider');
});

/** `const toast = useToast(); toast({ text, action: { label, run } })` */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useText();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastId = useRef(0);
  const show = useCallback((toast: ToastContent) => {
    const id = ++lastId.current;
    setToasts((shown) => [...shown, { ...toast, id }].slice(-AT_MOST));
  }, []);
  const dismiss = useCallback((id: number) => setToasts((shown) => shown.filter((toast) => toast.id !== id)), []);
  useUndoKey(toasts.findLast((toast) => toast.action), dismiss);

  return (
    <ToastContext value={show}>
      {children}
      {/* Clears the bottom bar on phones, and the running task above it when there is one. */}
      <ul
        aria-live="polite"
        aria-label={t('notices')}
        className="pointer-events-none fixed inset-x-3 bottom-18 z-50 mb-[env(safe-area-inset-bottom)] grid gap-2 md:inset-x-auto md:start-6 md:bottom-6 [body:has([data-running-now])_&]:max-md:bottom-32"
      >
        {toasts.map((toast) => <ToastRow key={toast.id} toast={toast} onDone={dismiss} />)}
      </ul>
    </ToastContext>
  );
}

/** Ctrl+Z, or Cmd+Z, does what the newest toast offers. Not while typing, nor behind an open dialog. */
function useUndoKey(toast: Toast | undefined, onDone: (id: number) => void) {
  const client = useQueryClient();
  useEffect(() => {
    if (!toast) return;
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.repeat || !isZ(event)) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      // The last thing done has no toast yet, and the key would undo the one before it.
      if (client.isMutating() > 0) return;
      event.preventDefault();
      onDone(toast.id);
      toast.action?.run();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [toast, onDone, client]);
}

/** By its place on the keyboard when the letter is not Latin: with the Arabic layout the same key writes «ئ». */
const isZ = ({ key, code }: KeyboardEvent) => (/^[a-z]$/i.test(key) ? key.toLowerCase() === 'z' : code === 'KeyZ');

function ToastRow({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  const { t } = useText();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const { action } = toast;
  const shownFor = action ? WITH_ACTION_FOR : SHOWN_FOR;
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => onDone(toast.id), shownFor);
    return () => clearTimeout(timer);
  }, [held, shownFor, onDone, toast.id]);

  return (
    // Phones show only the newest, so that a longer wait covers one row at most.
    <li
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className="pointer-events-auto flex min-h-12 max-md:not-last:hidden items-center justify-between gap-3 rounded-control bg-ink ps-4 pe-2 text-on-ink transition starting:translate-y-2 starting:opacity-0 md:max-w-md md:min-w-72"
    >
      <span className="py-2 text-sm [overflow-wrap:anywhere]">{toast.text}</span>
      {action && (
        <span className="flex shrink-0 items-center">
          <kbd aria-hidden dir="ltr" className="font-sans text-xs text-on-ink/75 max-md:hidden">{t('undoKey')}</kbd>
          <button
            type="button"
            aria-keyshortcuts="Control+Z"
            className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4 focus-visible:-outline-offset-2 focus-visible:outline-on-ink"
            onClick={() => {
              onDone(toast.id);
              action.run();
            }}
          >
            {action.label}
          </button>
        </span>
      )}
    </li>
  );
}
