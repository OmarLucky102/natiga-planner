import { Link } from 'react-router';
import { useText } from '@/i18n';
import { buttonStyle } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { PageTitle } from '@/ui/PageTitle';
import { Sheet } from '@/ui/Sheet';

export function NotFoundPage() {
  const { t } = useText();
  return (
    <>
      <PageTitle title={t('notFound.title')} />
      <Sheet>
        <EmptyNote action={<Link to="/" className={buttonStyle('primary')}>{t('notFound.action')}</Link>}>{t('notFound.text')}</EmptyNote>
      </Sheet>
    </>
  );
}
