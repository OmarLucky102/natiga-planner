import { type Label, zAreaColor, zLabelIcon, zSaveLabel } from '@life/contract';
import { type FormEvent, type RefObject, useState } from 'react';
import { useText } from '@/i18n';
import type { ApiFailure } from '@/lib/api';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { errorText } from '@/ui/errorText';
import { Field, Input } from '@/ui/Field';
import { AreaSquare } from '@/ui/ProjectMark';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';
import { LABEL_ICONS, LabelChip } from './LabelChip';

interface LabelDialogProps {
  /** Without it, a new label is made. */
  label?: Label;
  onClose: () => void;
  onSaved?: (label: Label) => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

export function LabelDialog({ returnFocus, ...props }: LabelDialogProps) {
  const { t } = useText('labels');
  return (
    <Dialog open onOpenChange={props.onClose} title={t(props.label ? 'edit' : 'create')} returnFocus={returnFocus}>
      <LabelForm {...props} />
    </Dialog>
  );
}

const choice = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-transparent px-2 has-checked:border-pen has-checked:bg-sunk';

function LabelForm({ label, onClose, onSaved }: LabelDialogProps) {
  const { t } = useText('labels');
  const { form, wrong, setWrong } = useWrongFields();
  const [name, setName] = useState(label?.name ?? '');
  const [color, setColor] = useState(label?.color ?? 'pink');
  const [icon, setIcon] = useState(label?.icon ?? 'tag');

  const ending = {
    onSuccess: (saved: Label) => {
      onClose();
      onSaved?.(saved);
    },
    onError: (failure: ApiFailure) => setWrong(failure.code === 'LABEL_NAME_TAKEN' ? ['name'] : wrongFrom(failure)),
  };
  const create = useAction('createLabel', ending);
  const update = useAction('updateLabel', ending);
  const save = label ? update : create;

  function submit(event: FormEvent) {
    event.preventDefault();
    // The dialog can be opened from inside another form.
    event.stopPropagation();
    save.reset();
    const checked = zSaveLabel.safeParse({ name, color, icon });
    setWrong(checked.success ? [] : wrongIn(checked.error));
    if (!checked.success) return;
    if (label) update.mutate({ params: { id: label.id }, body: checked.data });
    else create.mutate({ body: checked.data });
  }

  const nameError = save.error?.code === 'LABEL_NAME_TAKEN' ? errorText(save.error) : t('wrongName');
  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4">
      <Field label={t('name')} error={wrong.includes('name') ? nameError : undefined}>
        <Input name="name" autoFocus autoComplete="off" maxLength={30} value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <fieldset>
        <legend className="text-sm font-medium">{t('color')}</legend>
        <div className="grid grid-cols-2 gap-x-2 sm:grid-cols-3">
          {zAreaColor.options.map((each) => (
            <label key={each} className={choice}>
              <input type="radio" name="color" checked={each === color} onChange={() => setColor(each)} className="size-4 accent-pen" />
              <AreaSquare color={each} />
              {t(`account:settings.colors.${each}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-medium">{t('icon')}</legend>
        <div className="flex flex-wrap gap-1">
          {zLabelIcon.options.map((each) => {
            const Icon = LABEL_ICONS[each];
            return (
              <label key={each} title={t(`icons.${each}`)} className={choice}>
                <input type="radio" name="icon" aria-label={t(`icons.${each}`)} checked={each === icon} onChange={() => setIcon(each)} className="size-4 accent-pen" />
                <Icon aria-hidden className="size-5" style={{ color: `var(--area-${color})` }} />
              </label>
            );
          })}
        </div>
      </fieldset>
      {name.trim() && <p><LabelChip label={{ name, color, icon }} /></p>}
      {save.error && wrong.length === 0 && <p role="alert" className="font-medium">{errorText(save.error)}</p>}
      <DialogActions>
        <Button onClick={onClose}>{t('common:cancel')}</Button>
        <Button type="submit" look="primary" busy={save.isPending}>{t(label ? 'common:save' : 'common:add')}</Button>
      </DialogActions>
    </form>
  );
}
