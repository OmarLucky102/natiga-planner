import { useText } from '@/i18n';
import { Button } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { PageTitle } from '@/ui/PageTitle';
import { Sheet } from '@/ui/Sheet';

/** A screen that broke, or whose code did not load (offline, or after a new version was deployed). */
export function ErrorScreen() {
  const { t } = useText();
  return (
    <div role="alert">
      <PageTitle title={t('crash.title')} />
      <Sheet>
        <EmptyNote action={<Button look="primary" onClick={() => location.reload()}>{t('crash.action')}</Button>}>
          {t('crash.text')}
        </EmptyNote>
      </Sheet>
    </div>
  );
}
