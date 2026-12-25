import { ExternalLink as Icon } from 'lucide-react';
import { useText } from '@/i18n';

/** The address saved on a task or a project. Its name already links to its own page. */
export function ExternalLink({ url, name }: { url: string; name: string }) {
  const { t } = useText('year');
  const label = t('details.link', { name });
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-soft transition-colors hover:bg-sunk hover:text-ink md:size-9"
    >
      <Icon aria-hidden className="size-4 rtl:-scale-x-100" />
    </a>
  );
}
