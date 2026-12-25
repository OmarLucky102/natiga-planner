import { zChangePassword } from '@life/contract';
import type { FormEvent } from 'react';
import { useMe } from '@/app/session';
import { useText } from '@/i18n';
import { useAction } from '@/lib/data';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { Field } from '@/ui/Field';
import { PasswordInput } from '@/ui/PasswordInput';
import { useToast } from '@/ui/Toasts';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';

export function PasswordForm() {
  const { t } = useText('account');
  const { email } = useMe();
  const toast = useToast();
  const { form, wrong, setWrong } = useWrongFields();

  const change = useAction('changePassword', {
    onSuccess: () => {
      form.current?.reset();
      toast({ text: t('settings.passwordChanged') });
    },
    onError: (failure) => setWrong(failure.code === 'WRONG_PASSWORD' ? ['currentPassword'] : wrongFrom(failure)),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    change.reset();
    const checked = zChangePassword.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    setWrong(checked.success ? [] : wrongIn(checked.error));
    if (checked.success) change.mutate({ body: checked.data });
  }
  const refused = change.error ? errorText(change.error) : undefined;

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4 px-3 pt-2 pb-4 sm:px-4">
      {/* Tells a password manager which saved password to replace. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Field
        label={t('settings.currentPassword')}
        error={wrong.includes('currentPassword') ? (refused ?? t('wrong.password')) : undefined}
      >
        <PasswordInput name="currentPassword" autoComplete="current-password" />
      </Field>
      <Field label={t('settings.newPassword')} hint={t('passwordRule')} error={wrong.includes('newPassword') ? t('wrong.newPassword') : undefined}>
        <PasswordInput name="newPassword" autoComplete="new-password" />
      </Field>
      {refused && wrong.length === 0 && <p role="alert" className="font-medium">{refused}</p>}
      <Button type="submit" busy={change.isPending} className="justify-self-start">{t('settings.changePassword')}</Button>
    </form>
  );
}
