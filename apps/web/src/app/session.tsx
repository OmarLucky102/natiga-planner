import { type LocalDate, todayIn, type User } from '@life/contract';
import { useMutation } from '@tanstack/react-query';
import { createContext, useContext, useSyncExternalStore } from 'react';
import { api, type ApiFailure, serverNow } from '@/lib/api';

/** Filled by the gate, so every screen behind it has a signed-in user. */
export const SessionContext = createContext<{ user: User; leave: () => void } | null>(null);

function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('Used outside the signed-in screens');
  return session;
}

export const useMe = (): User => useSession().user;

const MINUTE = 60_000;
const watchers = new Set<() => void>();
let nextMinute: ReturnType<typeof setTimeout> | undefined;

/** Looks at every full minute, so at midnight in every time zone. One long wait would stand still while a device sleeps. */
function wait() {
  clearTimeout(nextMinute);
  nextMinute = setTimeout(look, MINUTE - (serverNow() % MINUTE));
}

function look() {
  wait();
  for (const watcher of watchers) watcher();
}

function watchTheDay(watcher: () => void) {
  if (watchers.size === 0) {
    wait();
    document.addEventListener('visibilitychange', look);
  }
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
    if (watchers.size > 0) return;
    clearTimeout(nextMinute);
    document.removeEventListener('visibilitychange', look);
  };
}

/** Today in the user's time zone. What uses it renders again when the day turns, and when the phone wakes up on another day. */
export function useToday(): LocalDate {
  const { timeZone } = useMe();
  return useSyncExternalStore(watchTheDay, () => todayIn(timeZone, serverNow()));
}

/** `const signOut = useSignOut()`, then `signOut.mutate()`. Leads to the sign-in page. */
export function useSignOut() {
  const { leave } = useSession();
  // Not useAction: refreshing every screen after signing out would only ask for data that is now refused.
  return useMutation<void, ApiFailure>({ mutationFn: () => api('logout'), onSuccess: leave });
}
