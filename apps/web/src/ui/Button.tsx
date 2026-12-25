import clsx from 'clsx';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ComponentProps, MouseEvent } from 'react';

export type ButtonLook = 'primary' | 'pen' | 'quiet' | 'danger';
export type ButtonSize = 'md' | 'sm';

const LOOKS: Record<ButtonLook, string> = {
  primary: 'bg-pen-fill font-semibold text-on-pen hover:bg-pen-fill/90',
  /** The one thing to do with each of many rows. */
  pen: 'border border-pen bg-sheet font-semibold text-pen hover:bg-pen/10',
  quiet: 'border border-line bg-sheet text-ink hover:border-line-strong hover:bg-sunk',
  // Not red: in this app red only means missed or late.
  danger: 'border-2 border-ink bg-sheet font-semibold text-ink hover:bg-ink hover:text-on-ink',
};
const SIZES: Record<ButtonSize, string> = {
  md: 'h-11 px-4',
  sm: 'h-11 px-3 text-sm md:h-9',
};

/** The classes of a button, for a link that should look like one. */
export const buttonStyle = (look: ButtonLook = 'quiet', size: ButtonSize = 'md') =>
  clsx(
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-progress',
    LOOKS[look],
    SIZES[size],
  );

interface ButtonProps extends ComponentProps<'button'> {
  look?: ButtonLook;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** Work is under way: the button keeps its place and focus but does nothing when pressed. */
  busy?: boolean;
}

export function Button({ look, size, icon, busy = false, type = 'button', className, onClick, children, ...rest }: ButtonProps) {
  const Icon = busy ? LoaderCircle : icon;
  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy) event.preventDefault();
    else onClick?.(event);
  };
  return (
    <button
      type={type}
      className={clsx(buttonStyle(look, size), className)}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={press}
      {...rest}
    >
      {Icon && <Icon aria-hidden className={clsx('size-4 shrink-0', busy && 'animate-spin')} />}
      {children}
    </button>
  );
}
