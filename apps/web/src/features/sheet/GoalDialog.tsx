import { type GoalKind, type LocalDate, MAX_GOAL_STEPS, type WeekGoal } from '@life/contract';
import { Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { errorText } from '@/ui/errorText';
import { Field, Input, Select } from '@/ui/Field';

const STEPS = Array.from({ length: MAX_GOAL_STEPS }, (_, index) => index + 1);

interface GoalDialogProps {
  start: LocalDate;
  kind: GoalKind;
  /** Left out for a new one. */
  goal?: WeekGoal;
  onClose: () => void;
}

export function GoalDialog({ start, kind, goal, onClose }: GoalDialogProps) {
  const { t } = useText('sheet');
  const [title, setTitle] = useState(goal?.title ?? '');
  const [target, setTarget] = useState(goal?.target ?? 3);
  const [atMost, setAtMost] = useState(goal?.atMost ?? false);
  const [wrongName, setWrongName] = useState(false);
  const [refused, setRefused] = useState<string>();
  const options = { onSuccess: onClose, onError: (failure: unknown) => setRefused(errorText(failure)) };
  const create = useAction('createWeekGoal', options);
  const update = useAction('updateWeekGoal', options);
  const remove = useAction('deleteWeekGoal', options);

  function submit(event: FormEvent) {
    event.preventDefault();
    setRefused(undefined);
    const written = title.trim();
    setWrongName(!written);
    if (!written) return;
    const body = { title: written, target, atMost };
    if (goal) update.mutate({ params: { id: goal.id }, body });
    else create.mutate({ params: { date: start }, body: { ...body, kind } });
  }

  return (
    <Dialog open onOpenChange={onClose} title={`${t(goal ? 'goal.editTitle' : 'goal.addTitle')}: ${t(`kind.${kind}`)}`}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label={t('goal.name')} hint={t(`empty.${kind}`)} error={wrongName ? t('goal.wrongName') : undefined}>
          <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} autoComplete="off" />
        </Field>
        <Field label={t('goal.target')} hint={t('goal.targetHint')}>
          <Select value={target} onChange={(event) => setTarget(Number(event.target.value))}>
            {STEPS.map((step) => <option key={step} value={step}>{step}</option>)}
          </Select>
        </Field>
        {(kind === 'challenge' || atMost) && (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={atMost} onChange={(event) => setAtMost(event.target.checked)} className="size-5 accent-pen-fill" />
            {t('goal.atMost')}
          </label>
        )}
        {refused && <p role="alert" className="text-sm font-medium">{refused}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {goal && <Button icon={Trash2} busy={remove.isPending} onClick={() => remove.mutate({ params: { id: goal.id } })} className="me-auto">{t('common:delete')}</Button>}
          <Button type="submit" look="primary" busy={create.isPending || update.isPending}>{t(goal ? 'common:save' : 'common:add')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
