import { CircleAlert } from 'lucide-react';
import { useText } from '@/i18n';
import { Button } from './Button';
import { errorText } from './errorText';

interface ErrorNoteProps {
  /** What a query or an action failed with. */
  failure: unknown;
  /** Shows "Try again". For a query, its `refetch`. */
  onRetry?: () => void;
  busy?: boolean;
}

export function ErrorNote({ failure, onRetry, busy }: ErrorNoteProps) {
  const { t } = useText();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-3">
      <CircleAlert aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 basis-48">{errorText(failure)}</p>
      {onRetry && <Button size="sm" busy={busy} onClick={() => onRetry()}>{t('retry')}</Button>}
    </div>
  );
}
