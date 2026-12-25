import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { currentLocale, setLocale } from '@/i18n';
import { setSignedOutHandler } from '@/lib/api';
import { useApi } from '@/lib/data';
import { ErrorNote } from '@/ui/ErrorNote';
import { Sheet } from '@/ui/Sheet';
import { BarePage } from './BarePage';
import { LoadingScreen } from './LoadingScreen';
import { SessionContext } from './session';

/** Lets the signed-in person through, and sends anyone else to sign in or to create the account. */
export function Gate() {
  const client = useQueryClient();
  const location = useLocation();
  /** `expired`: the server ended the session. `left`: the person signed out. */
  const [over, setOver] = useState<'expired' | 'left'>();
  const me = useApi('me', undefined, { enabled: !over });

  useEffect(() => {
    setSignedOutHandler(() => setOver((reason) => reason ?? 'expired'));
    return () => setSignedOutHandler(() => {});
  }, []);

  const signedIn = Boolean(me.data);
  useEffect(() => {
    // The one account exists now, whatever was true when the app was opened. Not told to the welcome page
    // itself: it would lead to the sign-in page while the new account is on its way in.
    if (signedIn) client.setQueryData(['authStatus', null], { registrationOpen: false, setupCodeRequired: false });
  }, [client, signedIn]);

  const locale = me.data?.locale;
  useEffect(() => {
    if (locale && locale !== currentLocale()) setLocale(locale);
  }, [locale]);

  if (over) return <ToSignIn from={over === 'expired' ? location.pathname + location.search : '/'} />;
  if (me.data) {
    return <SessionContext value={{ user: me.data, leave: () => setOver('left') }}><Outlet /></SessionContext>;
  }
  if (me.error) return <Refused failure={me.error} onRetry={() => void me.refetch()} busy={me.isFetching} />;
  return <LoadingScreen />;
}

function ToSignIn({ from }: { from: string }) {
  const client = useQueryClient();
  const status = useApi('authStatus');
  useEffect(() => {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'authStatus' });
  }, [client]);

  if (status.data) return <Navigate to={status.data.registrationOpen ? '/welcome' : '/login'} replace state={{ from }} />;
  if (status.error) return <Refused failure={status.error} onRetry={() => void status.refetch()} busy={status.isFetching} />;
  return <LoadingScreen />;
}

function Refused(props: { failure: unknown; onRetry: () => void; busy: boolean }) {
  return (
    <BarePage><Sheet><ErrorNote {...props} /></Sheet></BarePage>
  );
}
