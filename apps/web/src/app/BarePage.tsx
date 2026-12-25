import type { ReactNode } from 'react';

/** A short message on its own page, where the shell cannot be shown. */
export function BarePage({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-md px-3 pt-28">{children}</main>;
}
