import type { AreaColor } from '@life/contract';
import type { DotKind } from './dots';

/** A dot as the map draws it: every kind has its own shape, so that none is told by color alone. */
export function DotMark({ kind, color, done = false }: { kind: DotKind; color?: AreaColor | null; done?: boolean }) {
  const area = `var(--area-${color ?? 'slate'})`;
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 shrink-0">
      {kind === 'idea' && <circle cx="8" cy="8" r="5.5" fill="var(--marker)" stroke="var(--pen)" strokeWidth="2" />}
      {kind === 'task' && <circle cx="8" cy="8" r="4" fill={done ? 'var(--green)' : 'var(--sheet)'} stroke={done ? 'var(--green)' : 'var(--line-strong)'} strokeWidth="1.5" />}
      {kind === 'project' && <circle cx="8" cy="8" r="7" fill={area} />}
      {kind === 'course' && <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill={area} />}
      {kind === 'label' && <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill={area} />}
      {kind === 'day' && <rect x="4" y="4" width="8" height="8" rx="1" fill="var(--soft)" />}
      {kind === 'week' && <rect x="2.5" y="2.5" width="11" height="11" rx="1" fill="var(--sheet)" stroke="var(--soft)" strokeWidth="2" />}
    </svg>
  );
}
