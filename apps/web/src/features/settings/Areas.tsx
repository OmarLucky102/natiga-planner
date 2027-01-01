import type { Area } from '@life/contract';
import { ArrowDown, ArrowUp, EllipsisVertical, Plus } from 'lucide-react';
import { type RefObject, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { smoothList } from '@/lib/motion';
import { Button, buttonStyle } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { errorText } from '@/ui/errorText';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Placeholder } from '@/ui/Placeholder';
import { AreaSquare } from '@/ui/ProjectMark';
import { SheetPart } from '@/ui/Sheet';
import { useToast } from '@/ui/Toasts';
import { AreaDialog } from './AreaDialog';
import { useAreaOrder } from './useAreaOrder';

type Asking = { about: 'new' } | { about: 'edit' | 'delete'; area: Area };

export function Areas() {
  const { t } = useText('account');
  const query = useApi('listAreas');
  const areas = query.data ?? [];
  const [shown, reorder] = useAreaOrder(areas);
  const [asking, setAsking] = useState<Asking>();
  const addButton = useRef<HTMLButtonElement>(null);
  /** What opened the dialog. */
  const opener = useRef<HTMLElement>(null);
  const close = () => setAsking(undefined);

  function ask(next: Asking, from: HTMLElement | null) {
    opener.current = from;
    setAsking(next);
  }

  function move(area: Area, step: 1 | -1) {
    const from = shown.indexOf(area);
    const order = shown.filter((other) => other !== area);
    order.splice(from + step, 0, area);
    reorder(order);
  }

  return (
    <SheetPart
      title={t('settings.areas')}
      aside={(
        <Button ref={addButton} size="sm" icon={Plus} onClick={() => ask({ about: 'new' }, addButton.current)}>
          {t('settings.addArea')}
        </Button>
      )}
    >
      <p className="px-3 pt-1 pb-3 text-sm text-soft sm:px-4">{t('settings.areasHint')}</p>
      {query.error && <ErrorNote failure={query.error} onRetry={() => void query.refetch()} busy={query.isFetching} />}
      {!query.data && !query.error && <Placeholder lines={4} />}
      <ul ref={smoothList} aria-label={t('settings.areas')} className="divide-y divide-dashed divide-line border-t border-line empty:hidden">
        {shown.map((area, index) => (
          <AreaRow
            key={area.id}
            area={area}
            first={index === 0}
            last={index === shown.length - 1}
            onMove={(step) => move(area, step)}
            onAsk={(about, from) => ask({ about, area }, from)}
          />
        ))}
      </ul>
      {asking && asking.about !== 'delete' && (
        <AreaDialog area={asking.about === 'edit' ? asking.area : undefined} areas={areas} onClose={close} returnFocus={opener} />
      )}
      {asking?.about === 'delete' && (
        <DeleteArea area={asking.area} onClose={close} onDeleted={() => { opener.current = addButton.current; }} returnFocus={opener} />
      )}
    </SheetPart>
  );
}

interface AreaRowProps {
  area: Area;
  first: boolean;
  last: boolean;
  onMove: (step: 1 | -1) => void;
  onAsk: (about: 'edit' | 'delete', from: HTMLElement | null) => void;
}

function AreaRow({ area, first, last, onMove, onAsk }: AreaRowProps) {
  const { t } = useText('account');
  const trigger = useRef<HTMLButtonElement>(null);
  const { name } = area;
  // At either end the button only looks disabled: a really disabled one would drop the focus that got it there.
  const ending = (atEnd: boolean, step: 1 | -1) => ({
    'aria-disabled': atEnd,
    onClick: () => { if (!atEnd) onMove(step); },
    className: 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
  });
  return (
    <li className="flex items-center gap-2 py-1 ps-3 pe-1 sm:ps-4">
      <AreaSquare color={area.color} />
      <div className="min-w-0 flex-1">
        <p className="[overflow-wrap:anywhere]"><bdi>{name}</bdi></p>
        <p className="text-sm text-soft">{t('settings.projects', { count: area.projectCount })}</p>
      </div>
      <div className="flex">
        <IconButton icon={ArrowUp} label={t('settings.moveUp', { name })} {...ending(first, -1)} />
        <IconButton icon={ArrowDown} label={t('settings.moveDown', { name })} {...ending(last, 1)} />
        <Menu trigger={<IconButton ref={trigger} icon={EllipsisVertical} label={t('settings.areaMenu', { name })} />}>
          <MenuItem onSelect={() => onAsk('edit', trigger.current)}>{t('common:edit')}</MenuItem>
          <MenuItem onSelect={() => onAsk('delete', trigger.current)}>{t('common:delete')}</MenuItem>
        </Menu>
      </div>
    </li>
  );
}

interface DeleteAreaProps {
  area: Area;
  onClose: () => void;
  onDeleted: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

function DeleteArea({ area, onClose, onDeleted, returnFocus }: DeleteAreaProps) {
  const { t } = useText('account');
  const toast = useToast();
  const remove = useAction('deleteArea', {
    onSuccess: () => {
      onDeleted();
      onClose();
    },
    onError: (failure) => {
      toast({ text: errorText(failure) });
      onClose();
    },
  });
  const { name } = area;

  if (area.projectCount > 0) {
    return (
      <Dialog open onOpenChange={onClose} title={t('settings.areaInUse', { name })} description={t('common:errors.AREA_NOT_EMPTY')} returnFocus={returnFocus}>
        <DialogActions>
          <Button onClick={onClose}>{t('common:close')}</Button>
          <Link to="/projects" className={buttonStyle('primary')}>{t('settings.openProjects')}</Link>
        </DialogActions>
      </Dialog>
    );
  }
  return (
    <ConfirmDialog
      open
      onOpenChange={onClose}
      title={t('settings.deleteArea', { name })}
      text={t('settings.deleteAreaText')}
      confirmLabel={t('common:delete')}
      onConfirm={() => remove.mutate({ params: { id: area.id } })}
      busy={remove.isPending}
      returnFocus={returnFocus}
    />
  );
}
