import type { AreaColor, Label, LabelIcon, ProjectRef } from '@life/contract';
import {
  BookOpen, Folder, GraduationCap, Heart, Hourglass, House, Lightbulb, type LucideIcon, Phone, ShoppingCart, SquareCheck, Star, Tag, Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useText } from '@/i18n';

export const LABEL_ICONS: Record<LabelIcon, LucideIcon> = {
  tag: Tag, star: Star, heart: Heart, bolt: Zap, idea: Lightbulb, wait: Hourglass, phone: Phone, cart: ShoppingCart, book: BookOpen, home: House,
};

/** The words stay in ink, so that they read well on every color. */
function Chip({ color, icon: Icon, children }: { color: AreaColor; icon: LucideIcon; children: ReactNode }) {
  const ink = `var(--area-${color})`;
  return (
    <span
      className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-control border px-1.5 text-sm text-ink"
      style={{ borderColor: ink, background: `color-mix(in srgb, ${ink} 16%, transparent)` }}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" style={{ color: ink }} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}

export const LabelChip = ({ label }: { label: Pick<Label, 'name' | 'color' | 'icon'> }) => (
  <Chip color={label.color} icon={LABEL_ICONS[label.icon]}><bdi>{label.name}</bdi></Chip>
);

/** Leads to everything that has the label. Above a row's own link, which covers the row. */
export function LabelLink({ label }: { label: Label }) {
  const { t } = useText('labels');
  return (
    <Link
      to={`/labels/${label.id}`}
      title={t('showAll', { name: label.name })}
      className="relative inline-flex max-w-full min-w-0 rounded-control after:absolute after:-inset-x-1 after:-inset-y-2 hover:underline"
    >
      <LabelChip label={label} />
    </Link>
  );
}

export type Kind = 'task' | 'project' | 'course';
const KINDS: Record<Kind, { color: AreaColor; icon: LucideIcon }> = {
  task: { color: 'blue', icon: SquareCheck },
  project: { color: 'teal', icon: Folder },
  course: { color: 'violet', icon: GraduationCap },
};

/** What a thing belongs to. A task in no project of its own is just a task. */
export const kindOf = ({ kind, isInbox }: Pick<ProjectRef, 'kind' | 'isInbox'>): Kind => (isInbox ? 'task' : kind);

/** The label that comes by itself. `children` may say more than the name of the kind. */
export function KindChip({ kind, children }: { kind: Kind; children?: ReactNode }) {
  const { t } = useText('labels');
  return <Chip {...KINDS[kind]}>{children ?? t(`kinds.${kind}`)}</Chip>;
}
