import type { Priority, Task } from '@life/contract';
import clsx from 'clsx';
import { ArrowDown, ChevronDown, Flag } from 'lucide-react';
import type { ReactElement, RefObject } from 'react';
import { useText } from '@/i18n';
import { Menu, MenuChoice } from '@/ui/Menu';

/** In the order they are offered. */
export const PRIORITIES = ['high', 'normal', 'low'] as const satisfies Priority[];

const COLOR: Record<Priority, string> = { high: 'text-high', normal: 'text-normal', low: 'text-low' };

/** Its name and its own shape beside the color: a filled flag, a flag, an arrow down. */
export function PriorityMark({ priority, className }: { priority: Priority; className?: string }) {
  const { t } = useText();
  const Icon = priority === 'low' ? ArrowDown : Flag;
  return (
    <span className={clsx('inline-flex items-center gap-1 font-medium', COLOR[priority], className)}>
      <Icon aria-hidden className="size-4 shrink-0" fill={priority === 'high' ? 'currentColor' : 'none'} />
      {t(`priority.${priority}`)}
    </span>
  );
}

interface PriorityMenuProps {
  priority: Priority;
  onPick: (priority: Priority) => void;
  /** A `Button`. */
  trigger: ReactElement;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** The three priorities, each in its color. */
export function PriorityMenu({ priority, onPick, trigger, returnFocus }: PriorityMenuProps) {
  return (
    <Menu align="start" returnFocus={returnFocus} trigger={trigger}>
      {PRIORITIES.map((each) => (
        <MenuChoice key={each} checked={each === priority} onSelect={() => { if (each !== priority) onPick(each); }}>
          <PriorityMark priority={each} />
        </MenuChoice>
      ))}
    </Menu>
  );
}

/** A task's priority on its row. Pressing it opens the list. */
export function PriorityButton({ task, onChange }: { task: Task; onChange: (priority: Priority) => void }) {
  const { t } = useText();
  const { priority, title } = task;
  return (
    <PriorityMenu
      priority={priority}
      onPick={onChange}
      trigger={
        <button
          type="button"
          aria-label={t('priority.change', { title, now: t(`priority.${priority}`) })}
          // Taller than it looks, for a thumb. Above the title's link, which covers the text.
          className="relative inline-flex items-center rounded-control after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:underline"
        >
          <PriorityMark priority={priority} />
          <ChevronDown aria-hidden className={clsx('size-3.5 shrink-0', COLOR[priority])} />
        </button>
      }
    />
  );
}
