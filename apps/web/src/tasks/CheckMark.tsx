import clsx from 'clsx';

interface CheckMarkProps {
  done: boolean;
  label: string;
  onPress: () => void;
}

/** The square that finishes a task: the same square its day gets in the year, turning green the same way. */
export function CheckMark({ done, label, onPress }: CheckMarkProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={onPress}
      className="group inline-flex size-11 shrink-0 items-center justify-center rounded-control -outline-offset-4"
    >
      <span
        className={clsx(
          'inline-flex size-5.5 items-center justify-center rounded-cell border-2 transition-colors',
          done ? 'border-green bg-green' : 'border-line-strong group-hover:border-ink',
        )}
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-4 fill-none stroke-on-ink stroke-[2.5]">
          <path
            d="M3 8.5 6.5 12 13 4.5"
            pathLength={1}
            strokeDasharray="1 1"
            strokeLinecap="square"
            className={clsx('transition-[stroke-dashoffset] duration-300 ease-out', done ? '[stroke-dashoffset:0]' : 'opacity-0 [stroke-dashoffset:1]')}
          />
        </svg>
      </span>
    </button>
  );
}
