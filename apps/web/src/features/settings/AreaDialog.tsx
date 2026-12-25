import { type Area, zAreaColor, zCreateArea } from '@life/contract';
import { type FormEvent, type RefObject } from 'react';
import { useText } from '@/i18n';
import type { ApiFailure } from '@/lib/api';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { errorText } from '@/ui/errorText';
import { Field, Input } from '@/ui/Field';
import { AreaSquare } from '@/ui/ProjectMark';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';

interface AreaDialogProps {
  /** Without it, a new area is added. */
  area?: Area;
  areas: Area[];
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

export function AreaDialog({ area, onClose, returnFocus, areas }: AreaDialogProps) {
  const { t } = useText('account');
  return (
    <Dialog open onOpenChange={onClose} title={t(area ? 'settings.editArea' : 'settings.addArea')} returnFocus={returnFocus}>
      <AreaForm area={area} areas={areas} onClose={onClose} />
    </Dialog>
  );
}

function AreaForm({ area, areas, onClose }: Omit<AreaDialogProps, 'returnFocus'>) {
  const { t } = useText('account');
  const { form, wrong, setWrong } = useWrongFields();
  const unused = zAreaColor.options.find((color) => !areas.some((other) => other.color === color));

  const ending = {
    onSuccess: onClose,
    onError: (failure: ApiFailure) => setWrong(failure.code === 'AREA_NAME_TAKEN' ? ['name'] : wrongFrom(failure)),
  };
  const create = useAction('createArea', ending);
  const update = useAction('updateArea', ending);
  const save = area ? update : create;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.reset();
    const checked = zCreateArea.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    setWrong(checked.success ? [] : wrongIn(checked.error));
    if (!checked.success) return;
    if (area) update.mutate({ params: { id: area.id }, body: checked.data });
    else create.mutate({ body: checked.data });
  }

  const nameError = save.error?.code === 'AREA_NAME_TAKEN' ? errorText(save.error) : t('settings.wrongAreaName');
  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4">
      <Field label={t('settings.areaName')} error={wrong.includes('name') ? nameError : undefined}>
        <Input name="name" autoFocus autoComplete="off" defaultValue={area?.name} />
      </Field>
      <fieldset>
        <legend className="text-sm font-medium">{t('settings.areaColor')}</legend>
        <div className="grid grid-cols-2 gap-x-4">
          {zAreaColor.options.map((color) => (
            <label key={color} className="flex h-11 cursor-pointer items-center gap-2">
              <input type="radio" name="color" value={color} defaultChecked={color === (area?.color ?? unused ?? 'blue')} className="size-4 accent-pen" />
              <AreaSquare color={color} />
              {t(`settings.colors.${color}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {save.error && wrong.length === 0 && <p role="alert" className="font-medium">{errorText(save.error)}</p>}
      <DialogActions>
        <Button onClick={onClose}>{t('common:cancel')}</Button>
        <Button type="submit" look="primary" busy={save.isPending}>{t(area ? 'common:save' : 'common:add')}</Button>
      </DialogActions>
    </form>
  );
}
