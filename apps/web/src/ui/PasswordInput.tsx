import { Eye, EyeOff } from 'lucide-react';
import { type ComponentProps, useState } from 'react';
import { useText } from '@/i18n';
import { Input } from './Field';
import { IconButton } from './IconButton';

/** A password can be looked at before sending: there is no second field to catch a typing mistake. */
export function PasswordInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  const { t } = useText();
  const [shown, setShown] = useState(false);
  return (
    <div dir="ltr" className="relative">
      <Input {...props} dir="ltr" type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} className="pe-12" />
      <IconButton
        icon={shown ? EyeOff : Eye}
        label={t(shown ? 'password.hide' : 'password.show')}
        onClick={() => setShown(!shown)}
        className="absolute end-0 top-0 md:end-1 md:top-1"
      />
    </div>
  );
}
