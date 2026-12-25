import { zLogin } from '@life/contract';
import type { FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { Button } from '@/ui/Button';
import { errorText } from '@/ui/errorText';
import { Field, Input } from '@/ui/Field';
import { PasswordInput } from '@/ui/PasswordInput';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';
import { SignInFrame } from './SignInFrame';
import { useSignedIn } from './useSignedIn';

export default function LoginPage() {
  const { t } = useText('account');
  const { state } = useLocation();
  const signedIn = useSignedIn();
  const { form, wrong, setWrong } = useWrongFields();
  // Only to send a first visit to the right page. The form does not wait for it.
  const status = useApi('authStatus');
  const login = useAction('login', { onSuccess: signedIn, onError: (failure) => setWrong(wrongFrom(failure)) });

  if (status.data?.registrationOpen) return <Navigate to="/welcome" replace state={state} />;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = zLogin.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    setWrong(checked.success ? [] : wrongIn(checked.error));
    if (checked.success) login.mutate({ body: checked.data });
  }
  const error = (name: string) => (wrong.includes(name) ? t(`wrong.${name}`) : undefined);

  return (
    <SignInFrame title={t('login.title')}>
      <form ref={form} onSubmit={submit} noValidate className="grid gap-5 p-4 sm:p-6">
        <Field label={t('email')} error={error('email')}>
          <Input name="email" type="email" autoComplete="username" />
        </Field>
        <Field label={t('password')} error={error('password')}>
          <PasswordInput name="password" autoComplete="current-password" />
        </Field>
        {login.error && wrong.length === 0 && <p role="alert" className="font-medium">{errorText(login.error)}</p>}
        <Button type="submit" look="primary" busy={login.isPending}>{t('login.submit')}</Button>
      </form>
    </SignInFrame>
  );
}
