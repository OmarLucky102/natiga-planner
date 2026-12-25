import { MAX_COURSE_TASKS, zAddLessons } from '@life/contract';
import { Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { westernDigits } from '@/lib/format';
import { Button } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Input } from '@/ui/Field';
import { useWrongFields } from '@/ui/useWrongFields';

/** Adds numbered lessons after the last one. */
export function AddLessons({ courseId }: { courseId: string }) {
  const { t } = useText('projects');
  const { form, wrong, setWrong } = useWrongFields();
  const [count, setCount] = useState('');
  const adding = useAction('addLessons', {
    onSuccess: () => setCount(''),
    // The count was checked here already, so what the server refuses is a course that would grow too long.
    onError: (failure) => { if (failure.code === 'VALIDATION') setWrong(['tooMany']); },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = zAddLessons.safeParse({ count: Number(westernDigits(count)) });
    if (!checked.success) return setWrong(['count']);
    setWrong([]);
    adding.mutate({ params: { id: courseId }, body: checked.data });
  }

  const error = wrong.includes('count')
    ? t('wrong.lessonCount')
    : wrong.includes('tooMany') ? t('addLessons.tooMany', { max: MAX_COURSE_TASKS }) : undefined;

  return (
    <form ref={form} onSubmit={submit} noValidate className="px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-start gap-2">
        <Field label={t('addLessons.count')} error={error} className="max-w-60 min-w-0 flex-1 basis-40">
          <Input inputMode="numeric" autoComplete="off" value={count} onChange={(event) => setCount(event.target.value)} />
        </Field>
        <Button type="submit" icon={Plus} busy={adding.isPending} className="mt-6.5">{t('addLessons.action')}</Button>
      </div>
      {adding.error && wrong.length === 0 && <ErrorNote failure={adding.error} />}
      <p role="status" className="sr-only">{adding.isSuccess && t('addLessons.done')}</p>
    </form>
  );
}
