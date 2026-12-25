import { zRegister } from '@life/contract';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useText } from '@/i18n';
import { useAction, useApi } from '@/lib/data';
import { Button } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { errorText } from '@/ui/errorText';
import { Field, Input } from '@/ui/Field';
import { PasswordInput } from '@/ui/PasswordInput';
import { Placeholder } from '@/ui/Placeholder';
import { deviceTimeZone, TimeZoneSelect } from '@/ui/TimeZoneSelect';
import { useToast } from '@/ui/Toasts';
import { useWrongFields, wrongFrom, wrongIn } from '@/ui/useWrongFields';
import { SignInFrame } from './SignInFrame';
import { useSignedIn } from './useSignedIn';

/** First run: creates the only account. */
export default function WelcomePage() {
  const { t } = useText('account');
  const { state } = useLocation();
  const status = useApi('authStatus');
  if (status.data && !status.data.registrationOpen) return <Navigate to="/login" replace state={state} />;
  return (
    <SignInFrame title={t('welcome.title')} intro={t('welcome.intro')}>
      {status.data && <WelcomeForm setupCodeRequired={status.data.setupCodeRequired} onTaken={() => void status.refetch()} />}
      {!status.data && (status.error
        ? <ErrorNote failure={status.error} onRetry={() => void status.refetch()} busy={status.isFetching} />
        : <Placeholder lines={4} />)}
    </SignInFrame>
  );
}

function WelcomeForm({ setupCodeRequired, onTaken }: { setupCodeRequired: boolean; onTaken: () => void }) {
  const { t, locale } = useText('account');
  const signedIn = useSignedIn();
  const toast = useToast();
  const { form, wrong, setWrong } = useWrongFields();
  const [zone] = useState(deviceTimeZone);

  const register = useAction('register', {
    onSuccess: signedIn,
    onError: (failure) => {
      if (failure.code === 'REGISTRATION_CLOSED') {
        // Asking again leads to the sign-in page, so the reason has to outlive this one.
        toast({ text: errorText(failure) });
        onTaken();
      } else {
        setWrong(failure.code === 'SETUP_CODE_INVALID' ? ['setupCode'] : wrongFrom(failure));
      }
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const written = Object.fromEntries(new FormData(event.currentTarget));
    const checked = zRegister.safeParse({ ...written, locale });
    const missing = checked.success ? [] : wrongIn(checked.error);
    if (setupCodeRequired && !written.setupCode) missing.push('setupCode');
    setWrong(missing);
    if (checked.success && missing.length === 0) register.mutate({ body: checked.data });
  }
  const error = (name: string, text = name) => (wrong.includes(name) ? t(`wrong.${text}`) : undefined);

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-5 p-4 sm:p-6">
      <Field label={t('displayName')} error={error('displayName')}>
        <Input name="displayName" autoComplete="name" />
      </Field>
      <Field label={t('email')} error={error('email')}>
        <Input name="email" type="email" autoComplete="username" />
      </Field>
      <Field label={t('password')} hint={t('passwordRule')} error={error('password', 'newPassword')}>
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field label={t('timeZone')} hint={t('timeZoneHint')} error={error('timeZone')}>
        <TimeZoneSelect name="timeZone" known={zone} defaultValue={zone} />
      </Field>
      {setupCodeRequired && (
        <Field label={t('setupCode')} hint={t('setupCodeHint')} error={error('setupCode')}>
          <Input name="setupCode" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </Field>
      )}
      {register.error && wrong.length === 0 && <p role="alert" className="font-medium">{errorText(register.error)}</p>}
      <Button type="submit" look="primary" busy={register.isPending}>{t('welcome.submit')}</Button>
    </form>
  );
}
