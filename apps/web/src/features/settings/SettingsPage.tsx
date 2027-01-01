import { useMe, useSignOut } from '@/app/session';
import { type ThemeChoice, useTheme } from '@/app/theme';
import { useText } from '@/i18n';
import { useSounds } from '@/lib/sounds';
import { Button } from '@/ui/Button';
import { ErrorNote } from '@/ui/ErrorNote';
import { Field, Select } from '@/ui/Field';
import { PageTitle } from '@/ui/PageTitle';
import { Sheet, SheetPart } from '@/ui/Sheet';
import { Areas } from './Areas';
import { DetailsForm } from './DetailsForm';
import { Notices } from './Notices';
import { Labels } from './Labels';
import { PasswordForm } from './PasswordForm';

export default function SettingsPage() {
  const { t } = useText('account');
  return (
    <>
      <PageTitle title={t('settings.title')} />
      <div className="grid grid-cols-1 items-start gap-3 md:gap-4 lg:grid-cols-2">
        <Sheet>
          <SheetPart title={t('settings.you')}><DetailsForm /></SheetPart>
          <SheetPart title={t('settings.look')}><Theme /><Sounds /></SheetPart>
          <Notices />
        </Sheet>
        <Sheet>
          <Areas />
          <Labels />
          <SheetPart title={t('settings.passwordTitle')}><PasswordForm /></SheetPart>
          <SignOut />
        </Sheet>
      </div>
    </>
  );
}

/** Belongs to this device and not to the account, so it takes effect without saving. */
function Theme() {
  const { t } = useText('account');
  const [theme, setTheme] = useTheme();
  return (
    <Field label={t('settings.theme')} className="px-3 pt-2 pb-4 sm:px-4">
      <Select value={theme} onChange={({ target }) => setTheme(target.value as ThemeChoice)}>
        {(['system', 'light', 'dark'] as const).map((choice) => <option key={choice} value={choice}>{t(`settings.${choice}`)}</option>)}
      </Select>
    </Field>
  );
}

/** Also only for this device. */
function Sounds() {
  const { t } = useText('account');
  const [on, setOn] = useSounds();
  return (
    <div className="px-3 pb-4 sm:px-4">
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input type="checkbox" checked={on} onChange={({ target }) => setOn(target.checked)} aria-describedby="sounds-hint" className="size-5 accent-pen-fill" />
        {t('common:sounds')}
      </label>
      <p id="sounds-hint" className="text-sm text-soft">{t('settings.soundsHint')}</p>
    </div>
  );
}

function SignOut() {
  const { t } = useText('account');
  const { email } = useMe();
  const signOut = useSignOut();
  return (
    <SheetPart>
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-4 sm:px-4">
        <p className="min-w-0 text-soft [overflow-wrap:anywhere]">{t('settings.signedInAs', { email })}</p>
        <Button busy={signOut.isPending} onClick={() => signOut.mutate()}>{t('settings.signOut')}</Button>
      </div>
      {signOut.error && <ErrorNote failure={signOut.error} />}
    </SheetPart>
  );
}
