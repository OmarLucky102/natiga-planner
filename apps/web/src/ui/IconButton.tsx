import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** Says what the button does; read by screen readers and shown on hover. */
  label: string;
  /** For icons that point forward or back. */
  flip?: boolean;
}

export function IconButton({ icon: Icon, label, flip = false, type = 'button', className, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-control text-soft transition-colors hover:bg-sunk hover:text-ink md:size-9',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden className={clsx('size-5', flip && 'rtl:-scale-x-100')} />
    </button>
  );
}
