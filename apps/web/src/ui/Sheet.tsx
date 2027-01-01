import clsx from 'clsx';
import type { ReactNode } from 'react';
import { smoothCards } from '@/lib/motion';

/** What a screen is made of: each child is a white card on the ruled page. */
export function Sheet({ children, className }: { children: ReactNode; className?: string }) {
  return <div ref={smoothCards} className={clsx('grid grid-cols-1 gap-3 *:min-w-0 *:overflow-clip *:rounded-card *:border *:border-line *:bg-sheet *:animate-appear md:gap-4', className)}>{children}</div>;
}

interface SheetPartProps {
  title?: string;
  /** Beside the title: a count, a button. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A card with its own heading. Lists go in as they are; other content brings its own padding. */
export function SheetPart({ title, aside, children, className }: SheetPartProps) {
  return (
    <section className={className}>
      {title && (
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 px-3 pt-2 sm:px-4">
          <h2 className="font-semibold">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
