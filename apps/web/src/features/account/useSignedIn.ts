import type { User } from '@life/contract';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';

/** The address that sent the person here, left by the gate. */
function wantedAddress(state: unknown): string {
  return typeof state === 'object' && state !== null && 'from' in state && typeof state.from === 'string' ? state.from : '/';
}

/** After signing in: remembers who it is, and goes back to the address that was asked for. */
export function useSignedIn(): (user: User) => void {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { state } = useLocation();
  return (user) => {
    client.setQueryData(['me', null], user);
    void navigate(wantedAddress(state), { replace: true });
  };
}
