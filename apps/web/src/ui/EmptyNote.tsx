import type { ReactNode } from 'react';

/** Nothing here yet: `children` say what to do next, `action` does it. */
export function EmptyNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-5 text-soft">
      <p className="max-w-prose">{children}</p>
      {action}
    </div>
  );
}
