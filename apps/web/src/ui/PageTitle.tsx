import type { ReactNode } from 'react';
import { useDocumentTitle } from './useDocumentTitle';

/** The one `h1` of a screen, which also names the browser tab. `children` are the actions beside it. */
export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  useDocumentTitle(title);
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
      <h1 className="min-w-0 font-hand text-[1.75rem] leading-snug font-medium text-pen md:text-3xl [overflow-wrap:anywhere]"><bdi>{title}</bdi></h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
