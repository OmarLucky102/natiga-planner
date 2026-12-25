import { useEffect } from 'react';
import { useText } from '@/i18n';

/** Names the browser tab. `PageTitle` does this already; only a screen without one needs it. */
export function useDocumentTitle(title: string): void {
  const { t } = useText();
  const full = `${title} | ${t('appName')}`;
  useEffect(() => {
    document.title = full;
  }, [full]);
}
