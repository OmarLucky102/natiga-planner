import { useText } from '@/i18n';

/** Quiet lines that hold the place of a list while there is nothing earlier to show. */
export function Placeholder({ lines = 3 }: { lines?: number }) {
  const { t } = useText();
  return (
    <div role="status" className="animate-wait divide-y divide-dashed divide-line">
      <span className="sr-only">{t('loading')}</span>
      {Array.from({ length: lines }, (_, line) => (
        <div key={line} aria-hidden className="flex h-14 items-center px-4"><div className="h-3 w-2/5 bg-sunk" /></div>
      ))}
    </div>
  );
}
