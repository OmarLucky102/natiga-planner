import { type Project, type ProjectKind, zCreateProject, zUpdateProject } from '@life/contract';
import { type FormEvent, type RefObject, useState } from 'react';
import { useText } from '@/i18n';
import type { ApiFailure } from '@/lib/api';
import { useAction, useApi } from '@/lib/data';
import { westernDigits } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Dialog, DialogActions } from '@/ui/Dialog';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';
import { FoldMark } from './FoldMark';

interface ProjectDialogProps {
  /** The one to edit. Without it a new one is added. */
  project?: Project;
  /** What a new one starts as. */
  kind?: ProjectKind;
  onClose: () => void;
  /** Called with the fresh project, after the dialog has asked to be closed. */
  onSaved?: (project: Project) => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

export function ProjectDialog({ project, kind, onClose, onSaved, returnFocus }: ProjectDialogProps) {
  const { t } = useText('projects');
  return (
    <Dialog open onOpenChange={onClose} title={project ? t(`form.edit.${project.kind}`) : t('new')} returnFocus={returnFocus}>
      <ProjectForm
        project={project}
        firstKind={project?.kind ?? kind ?? 'project'}
        onCancel={onClose}
        onSaved={(saved) => {
          onClose();
          onSaved?.(saved);
        }}
      />
    </Dialog>
  );
}

const DETAILS = ['areaId', 'url', 'startDate', 'dueDate', 'note'];

interface ProjectFormProps {
  project?: Project;
  firstKind: ProjectKind;
  onCancel: () => void;
  onSaved: (project: Project) => void;
}

function ProjectForm({ project, firstKind, onCancel, onSaved }: ProjectFormProps) {
  const { t } = useText('projects');
  const [kind, setKind] = useState(firstKind);
  const [showsMore, setShowsMore] = useState(false);
  const { form, wrong, setWrong } = useWrongFields();
  const creating = useAction('createProject');
  const updating = useAction('updateProject');
  const failure = creating.error ?? updating.error;

  const errorOf = (field: string) => (wrong.includes(field) ? t(`wrong.${field}`) : undefined);
  const refused = (problem: ApiFailure) => showWrong(wrongFrom(problem));

  function showWrong(fields: string[]) {
    // A field inside the folded part cannot be seen or focused.
    if (fields.some((field) => DETAILS.includes(field))) setShowsMore(true);
    setWrong(fields);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const fields = {
      name: text('name'),
      areaId: text('areaId') || undefined,
      url: text('url') || null,
      startDate: text('startDate') || null,
      dueDate: text('dueDate') || null,
      note: text('note') || null,
    };
    // The browser gives a half-written date as empty.
    const unreadable = [...event.currentTarget.elements].flatMap((element) =>
      element instanceof HTMLInputElement && element.validity.badInput ? [element.name] : [],
    );

    if (project) {
      const checked = zUpdateProject.safeParse(fields);
      if (unreadable.length > 0 || !checked.success) return showWrong([...unreadable, ...(checked.error ? wrongIn(checked.error) : [])]);
      setWrong([]);
      return updating.mutate({ params: { id: project.id }, body: checked.data }, { onSuccess: onSaved, onError: refused });
    }
    const lessonCount = westernDigits(text('lessonCount'));
    const checked = zCreateProject.safeParse({ ...fields, kind, lessonCount: lessonCount ? Number(lessonCount) : undefined });
    if (unreadable.length > 0 || !checked.success) return showWrong([...unreadable, ...(checked.error ? wrongIn(checked.error) : [])]);
    setWrong([]);
    creating.mutate({ body: checked.data }, { onSuccess: onSaved, onError: refused });
  }

  const details = (
    <div className="grid gap-4">
      <AreaField project={project} error={errorOf('areaId')} />
      <Field label={t('form.url')} error={errorOf('url')}>
        <Input type="url" name="url" defaultValue={project?.url ?? ''} autoComplete="off" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('form.startDate')} error={errorOf('startDate')}>
          <Input type="date" name="startDate" defaultValue={project?.startDate ?? ''} />
        </Field>
        <Field label={t('form.dueDate')} error={errorOf('dueDate')}>
          <Input type="date" name="dueDate" defaultValue={project?.dueDate ?? ''} />
        </Field>
      </div>
      <Field label={t('form.note')} error={errorOf('note')}>
        <Textarea name="note" defaultValue={project?.note ?? ''} />
      </Field>
    </div>
  );

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4">
      {!project && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('form.kind')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['project', 'course'] as const).map((choice) => (
              <label
                key={choice}
                className="flex h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 has-checked:border-2 has-checked:border-pen has-checked:font-semibold"
              >
                <input type="radio" name="kind" checked={kind === choice} onChange={() => setKind(choice)} className="size-4 accent-pen" />
                {t(`kind.${choice}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label={t('form.name')} error={errorOf('name')}>
        <Input name="name" defaultValue={project?.name ?? ''} maxLength={200} autoComplete="off" />
      </Field>
      {!project && kind === 'course' && (
        <Field label={t('form.lessonCount')} hint={t('form.lessonCountHint')} error={errorOf('lessonCount')}>
          <Input name="lessonCount" inputMode="numeric" autoComplete="off" />
        </Field>
      )}
      {project ? details : (
        <details open={showsMore} onToggle={(event) => setShowsMore(event.currentTarget.open)}>
          <summary className="flex min-h-11 items-center font-medium"><FoldMark />{t('form.more')}</summary>
          <div className="pt-2">{details}</div>
        </details>
      )}
      {failure && wrong.length === 0 && <ErrorNote failure={failure} />}
      <DialogActions>
        <Button onClick={onCancel}>{t('common:cancel')}</Button>
        <Button type="submit" look="primary" busy={creating.isPending || updating.isPending}>
          {project ? t('common:save') : t(`form.add.${kind}`)}
        </Button>
      </DialogActions>
    </form>
  );
}

/** A new project starts in the first area, as it does on the server. */
function AreaField({ project, error }: { project?: Project; error?: string }) {
  const { t } = useText('projects');
  const areas = useApi('listAreas');
  const [picked, setPicked] = useState(project?.area.id);
  const options = areas.data ?? (project ? [project.area] : []);
  return (
    <Field label={t('form.area')} error={error}>
      <Select name="areaId" value={picked ?? options[0]?.id ?? ''} onChange={(event) => setPicked(event.target.value)}>
        {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Select>
    </Field>
  );
}
