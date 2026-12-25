import { ChevronRight } from 'lucide-react';

/** The arrow of a `summary`: forward while it is folded, down when it is open. */
export function FoldMark() {
  return (
    <ChevronRight
      aria-hidden
      className="me-2 size-4 shrink-0 transition-transform rtl:-scale-x-100 [details[open]>summary>&]:rotate-90 rtl:[details[open]>summary>&]:-rotate-90"
    />
  );
}
