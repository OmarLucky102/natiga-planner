import { type FocusEvent, useEffect, useRef } from 'react';

/**
 * Starting, pausing or moving a task takes the pressed button away together with its row, and the keyboard would be
 * back at the top of the page. This moves the focus to the same task in its new place, or to the sheet when the task
 * is gone. Spread the result on the element around the lists.
 */
export function useFocusOnTask() {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<{ element: Element; address?: string | null }>(undefined);

  useEffect(() => {
    if (!last.current || last.current.element.isConnected || document.activeElement !== document.body) return;
    const { address } = last.current;
    last.current = undefined;
    const link = address ? ref.current?.querySelector<HTMLElement>(`a[href="${address}"]`) : undefined;
    (link ?? ref.current)?.focus({ preventScroll: true });
  });

  const onFocus = ({ target }: FocusEvent) => {
    const row = target.closest('li, section');
    last.current = { element: target, address: row?.querySelector('a[href^="/tasks/"]')?.getAttribute('href') };
  };

  return { ref, onFocus, tabIndex: -1 };
}
