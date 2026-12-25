import type { useDraggable } from '@dnd-kit/core';
import clsx from 'clsx';
import { GripVertical } from 'lucide-react';
import type { CSSProperties, ReactNode, SyntheticEvent } from 'react';

type Drag = Pick<ReturnType<typeof useDraggable>, 'attributes' | 'listeners' | 'setNodeRef' | 'setActivatorNodeRef' | 'isDragging'>;

/** Events of the row's menus and dialogs reach it through React's tree, though they are elsewhere on the page. */
const ownOnly = (listeners: Drag['listeners']) =>
  Object.fromEntries(Object.entries(listeners ?? {}).map(([name, listen]) => [
    name,
    (event: SyntheticEvent) => { if (event.currentTarget.contains(event.target as Node)) listen(event); },
  ]));

interface DragRowProps {
  drag: Drag;
  /** What the keyboard's handle is called. */
  handle: string;
  /** The row cannot be dragged now. */
  fixed?: boolean;
  style?: CSSProperties;
  className?: string;
  children: ReactNode;
}

/**
 * A row that can be dragged by any part of it with a mouse, or after a short press with a finger. The keyboard has its
 * own handle, seen only while it has the focus.
 */
export function DragRow({ drag, handle, fixed = false, style, className, children }: DragRowProps) {
  return (
    <li
      ref={drag.setNodeRef}
      style={style}
      {...ownOnly(drag.listeners)}
      className={clsx('relative', !fixed && 'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]', className)}
    >
      {!fixed && (
        <button
          type="button"
          ref={drag.setActivatorNodeRef}
          {...drag.attributes}
          aria-label={handle}
          className="pointer-events-none absolute end-1 top-1 z-10 inline-flex size-9 items-center justify-center rounded-control border border-line-strong bg-sheet opacity-0 focus-visible:opacity-100"
        >
          <GripVertical aria-hidden className="size-5" />
        </button>
      )}
      {children}
    </li>
  );
}
