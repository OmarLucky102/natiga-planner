import { useText } from '@/i18n';

/** A calendar leaf torn in two by a check mark, with the name beside it. The same drawing is in `public/icon.svg`. */
export function Logo() {
  const { t } = useText();
  return (
    <span className="inline-flex items-center gap-2 font-print text-3xl leading-none font-bold">
      <svg aria-hidden viewBox="0 0 256 256" className="size-7 shrink-0">
        <path
          className="fill-green"
          d="M36 16H62V52H78V16H122V52H138V16H200L104 146 58 100 16 128V36A20 20 0 0 1 36 16Z"
        />
        <path className="fill-current" d="M240 24V220A20 20 0 0 1 220 240H36A20 20 0 0 1 16 220V162L56 135 107 186Z" />
      </svg>
      {t('appName')}
    </span>
  );
}
