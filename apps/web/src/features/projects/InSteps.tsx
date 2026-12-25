import type { Task } from '@life/contract';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { Button } from '@/ui/Button';

const STEP = 50;

/** Tasks a step at a time. A course can have hundreds, and every row has its own menu and buttons. `children` draws the list. */
export function InSteps({ tasks, children }: { tasks: Task[]; children: (shown: Task[]) => ReactNode }) {
  const { t } = useText('projects');
  const [shown, setShown] = useState(STEP);
  const list = useRef<HTMLDivElement>(null);
  const left = tasks.length - shown;

  // On to the first new task: it comes before the button, which may be gone.
  useEffect(() => {
    if (shown > STEP) list.current?.querySelectorAll('li')[shown - STEP]?.querySelector('a')?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <div ref={list}>
      {children(tasks.slice(0, shown))}
      {left > 0 && (
        <div className="border-t border-line p-3">
          <Button size="sm" onClick={() => setShown(shown + STEP)}>{t('showMore', { count: Math.min(left, STEP) })}</Button>
        </div>
      )}
    </div>
  );
}
