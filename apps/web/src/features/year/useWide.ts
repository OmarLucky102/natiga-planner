import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  addEventListener('resize', listener);
  return () => removeEventListener('resize', listener);
}

/** From 640px the whole year fits as one grid. Below that its days would be 6px wide. */
export const useWide = () => useSyncExternalStore(subscribe, () => innerWidth >= 640);
