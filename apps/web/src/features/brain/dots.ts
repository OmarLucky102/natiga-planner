import { type BrainDot, zLocalDate } from '@life/contract';
import { useText } from '@/i18n';
import { formatDay } from '@/lib/format';

export type DotKind = BrainDot['kind'];
/** The same order everywhere. */
export const DOT_KINDS: DotKind[] = ['idea', 'task', 'project', 'course', 'label', 'day', 'week'];

/** Names a dot in an address, also one that is not on the map. */
export const keyOf = ({ kind, id }: { kind: DotKind; id: string }) => `${kind}:${id}`;

/** The screen about what a dot stands for. */
export function pathOf({ kind, id }: { kind: DotKind; id: string }): string {
  switch (kind) {
    case 'idea': return `/ideas/${id}`;
    case 'task': return `/tasks/${id}`;
    case 'project':
    case 'course': return `/projects/${id}`;
    case 'label': return `/labels/${id}`;
    case 'day': return `/year/${id.slice(0, 4)}?day=${id}`;
    case 'week': return `/week/${id}/sheet`;
  }
}

/** The map that opens on one dot. */
export const brainPath = (dot?: { kind: DotKind; id: string }) => `/year/brain${dot ? `?at=${keyOf(dot)}` : ''}`;

/** Days and weeks are called by their date, in the language of the screen. */
export function useDotName() {
  const { t, locale } = useText('brain');
  return ({ kind, name }: Pick<BrainDot, 'kind' | 'name'>) => {
    if ((kind !== 'day' && kind !== 'week') || !zLocalDate.safeParse(name).success) return name;
    const day = formatDay(name, locale, { day: 'numeric', month: 'long', year: 'numeric' });
    return kind === 'week' ? t('weekOf', { day }) : day;
  };
}
