import type { TaskDetail } from '@life/contract';
import { Repeat } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { KindChip, kindOf, LabelLink } from '@/labels/LabelChip';
import { LabelMenu } from '@/labels/LabelMenu';
import { westernDigits } from '@/lib/format';
import { useShownTask } from '@/tasks/guesses';
import { PriorityMark, PriorityMenu } from '@/tasks/PriorityMark';
import { RepeatDialog } from '@/tasks/RepeatDialog';
import { useTaskActions } from '@/tasks/useTaskActions';
import { useRepeatText } from '@/tasks/useRepeatText';
import { Button } from '@/ui/Button';
import { durationText } from '@/ui/durationText';
import { Field, Input, Select, Textarea } from '@/ui/Field';
import { SheetPart } from '@/ui/Sheet';
import { DayField } from './DayField';
import { type SavedField, useSavedField } from './useSavedField';

/** Everything that can be written about a task. Each field saves on its own. */
export function DetailsPart({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  return (
    <SheetPart title={t('details')}>
      <div className="grid gap-4 px-3 pt-1 pb-5 sm:grid-cols-3 sm:px-4">
        <Name task={task} />
        <Project task={task} />
        <DayField task={task} />
        <Time task={task} />
        <Estimate task={task} />
        <PriorityField task={task} />
        {task.status !== 'done' && task.project.kind !== 'course' && <RepeatField task={task} />}
        <LabelsField task={task} />
        <WebLink task={task} />
        <Note task={task} />
      </div>
    </SheetPart>
  );
}

function Name({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const field = useSavedField({ task, stored: task.title, toChange: (title) => ({ title }), wrong: t('wrong.title') });
  return (
    <Saved field={field} label={t('name')} className="sm:col-span-3">
      <Input {...typed(field)} maxLength={200} autoComplete="off" />
    </Saved>
  );
}

function Project({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const projects = useApi('listProjects', { query: { status: 'active' } });
  const field = useSavedField({
    task,
    stored: task.project.id,
    toChange: (projectId) => ({ projectId }),
    wrong: t('wrong.project'),
  });
  // A paused or finished project is not in the list, but the task is still in it.
  // A course does not take a repeating task.
  const others = projects.data?.filter(({ id, kind }) => id !== task.project.id && !(task.repeat && kind === 'course')) ?? [];
  return (
    <Saved field={field} label={t('common:project')}>
      <Select value={field.value} onChange={(event) => field.choose(event.target.value)}>
        {[task.project, ...others].map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </Select>
    </Saved>
  );
}

function PriorityField({ task }: { task: TaskDetail }) {
  const { t } = useText();
  const { prioritize } = useTaskActions();
  const { priority } = useShownTask(task);
  return (
    <div className="grid content-start gap-1">
      <span aria-hidden className="text-sm font-medium">{t('priority.label')}</span>
      <PriorityMenu
        priority={priority}
        onPick={(next) => void prioritize(task, next)}
        trigger={
          <Button className="justify-start"><span className="sr-only">{t('priority.label')}: </span><PriorityMark priority={priority} /></Button>
        }
      />
    </div>
  );
}

function LabelsField({ task }: { task: TaskDetail }) {
  const { t } = useText('labels');
  const { label } = useTaskActions();
  const { labels } = useShownTask(task);
  return (
    <div className="grid content-start gap-1 sm:col-span-3">
      <span className="text-sm font-medium">{t('title')}</span>
      <div className="flex min-h-11 flex-wrap items-center gap-2 md:min-h-0">
        <KindChip kind={kindOf(task.project)} />
        {labels.map((each) => <LabelLink key={each.id} label={each} />)}
        <LabelMenu title={task.title} labels={labels} onChange={(next) => void label(task, next)} />
      </div>
    </div>
  );
}

function RepeatField({ task }: { task: TaskDetail }) {
  const { t } = useText();
  const repeatText = useRepeatText();
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  return (
    <div className="grid content-start gap-1 sm:col-span-2">
      <span aria-hidden className="text-sm font-medium">{t('repeat.label')}</span>
      <Button ref={trigger} icon={Repeat} aria-haspopup="dialog" onClick={() => setAsking(true)} className="h-auto min-h-11 justify-start py-1.5 text-start whitespace-normal">
        <span><span className="sr-only">{t('repeat.label')}: </span>{task.repeat ? repeatText(task.repeat) : t('repeat.none')}</span>
      </Button>
      {asking && <RepeatDialog task={task} onClose={() => setAsking(false)} returnFocus={trigger} />}
    </div>
  );
}

/** With a time, the task is an appointment. */
function Time({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const field = useSavedField({
    task,
    stored: task.plannedTime ?? '',
    toChange: (time) => ({ plannedTime: time || null }),
    wrong: t('wrong.time'),
  });
  return (
    <Saved field={field} label={t('appointment')} hint={t('appointmentHint')}>
      <Input {...typed(field)} type="time" />
    </Saved>
  );
}

/** Arabic keyboards type «٣٠» for 30. */
const toMinutes = (text: string) => (text === '' ? null : Number(westernDigits(text)));

function Estimate({ task }: { task: TaskDetail }) {
  const { t, locale } = useText('task');
  const field = useSavedField({
    task,
    stored: String(task.plannedMinutes ?? ''),
    toChange: (text) => ({ plannedMinutes: toMinutes(text) }),
    wrong: t('wrong.estimate'),
  });
  const minutes = toMinutes(field.value.trim()) ?? 0;
  const hint = minutes >= 60 && minutes <= 1440 ? t('estimateIs', { time: durationText(minutes * 60, locale) }) : t('estimateHint');
  return (
    <Saved field={field} label={t('estimate')} hint={hint}>
      <Input {...typed(field)} inputMode="numeric" autoComplete="off" />
    </Saved>
  );
}

function WebLink({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const field = useSavedField({
    task,
    stored: task.url ?? '',
    toChange: (url) => ({ url: url || null }),
    wrong: t('wrong.link'),
  });
  return (
    <Saved field={field} label={t('link')} className="sm:col-span-3">
      <Input {...typed(field)} type="url" autoComplete="off" />
    </Saved>
  );
}

function Note({ task }: { task: TaskDetail }) {
  const { t } = useText('task');
  const field = useSavedField({
    task,
    stored: task.note ?? '',
    toChange: (note) => ({ note: note || null }),
    wrong: t('wrong.note'),
  });
  return (
    <Saved field={field} label={t('note')} className="sm:col-span-3">
      <Textarea
        value={field.value}
        onChange={(event) => field.change(event.target.value)}
        onBlur={field.commit}
        className="field-sizing-content min-h-28"
      />
    </Saved>
  );
}

const typed = (field: SavedField) => ({
  value: field.value,
  onChange: (event: { target: { value: string } }) => field.change(event.target.value),
  onBlur: field.commit,
  onKeyDown: (event: KeyboardEvent) => {
    if (event.key === 'Enter') field.commit();
  },
});

interface SavedProps {
  field: SavedField;
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

/** A field that says beside its label whether it was saved, where the words move nothing else. */
function Saved({ field, label, hint, className, children }: SavedProps) {
  const { t } = useText('task');
  return (
    <div className={className}>
      <div className="relative">
        <Field label={label} hint={hint} error={field.error}>{children}</Field>
        <p role="status" className="absolute end-0 top-0 text-sm text-soft">
          {field.saved && t('saved')}
          {field.error && t('notSaved')}
        </p>
      </div>
      {field.retry && <Button size="sm" className="mt-2" onClick={field.retry}>{t('common:retry')}</Button>}
    </div>
  );
}
