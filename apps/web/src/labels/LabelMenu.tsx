import type { Label } from '@life/contract';
import { Plus, Tag } from 'lucide-react';
import { useRef, useState } from 'react';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { Menu, MenuChoice, MenuItem, MenuSeparator } from '@/ui/Menu';
import { LabelChip } from './LabelChip';
import { LabelDialog } from './LabelDialog';

interface LabelMenuProps {
  /** Whose labels, for screen readers. */
  title: string;
  labels: Label[];
  onChange: (labels: Label[]) => void;
}

/** A small button that opens the user's labels, to put them on or take them off, and to make a new one on the spot. */
export function LabelMenu({ title, labels, onChange }: LabelMenuProps) {
  const { t } = useText('labels');
  const trigger = useRef<HTMLButtonElement>(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Menu
        align="start"
        trigger={
          <button
            ref={trigger}
            type="button"
            aria-label={t('change', { title })}
            // Taller than it looks, for a thumb. Above a row's link, which covers the text.
            className="relative inline-flex items-center gap-1 rounded-control text-sm text-soft after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:text-ink hover:underline"
          >
            <Tag aria-hidden className="size-3.5 shrink-0" />{t('add')}
          </button>
        }
      >
        <Choices labels={labels} onChange={onChange} />
        <MenuItem icon={Plus} onSelect={() => setCreating(true)}>{t('create')}</MenuItem>
      </Menu>
      {creating && <LabelDialog onClose={() => setCreating(false)} onSaved={(label) => onChange([...labels, label])} returnFocus={trigger} />}
    </>
  );
}

/** Loaded only once the menu is open. */
function Choices({ labels, onChange }: Pick<LabelMenuProps, 'labels' | 'onChange'>) {
  const { data = [] } = useApi('listLabels');
  if (data.length === 0) return null;
  return (
    <>
      {data.map((label) => {
        const checked = labels.some(({ id }) => id === label.id);
        return (
          <MenuChoice key={label.id} checked={checked} stayOpen onSelect={() => onChange(checked ? labels.filter(({ id }) => id !== label.id) : [...labels, label])}>
            <LabelChip label={label} />
          </MenuChoice>
        );
      })}
      <MenuSeparator />
    </>
  );
}
