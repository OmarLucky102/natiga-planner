import * as Radix from '@radix-ui/react-dropdown-menu';
import clsx from 'clsx';
import { Check, type LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode, RefObject } from 'react';
import { useText } from '@/i18n';

interface MenuProps {
  /** A `Button` or `IconButton`. */
  trigger: ReactElement;
  children: ReactNode;
  align?: 'start' | 'end';
  onOpenChange?: (open: boolean) => void;
  /** Gets the focus after closing, instead of the trigger. */
  returnFocus?: RefObject<HTMLElement | null>;
}

export function Menu({ trigger, children, align = 'end', onOpenChange, returnFocus }: MenuProps) {
  const { locale } = useText();
  return (
    // Not modal: a modal menu hides the scrollbar, which moves the whole page sideways.
    <Radix.Root dir={locale === 'ar' ? 'rtl' : 'ltr'} modal={false} onOpenChange={onOpenChange}>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            if (!returnFocus?.current) return;
            event.preventDefault();
            returnFocus.current.focus();
          }}
          className="z-50 origin-(--radix-dropdown-menu-content-transform-origin) animate-menu max-h-(--radix-dropdown-menu-content-available-height) max-w-[min(20rem,calc(100vw-1rem))] min-w-44 overflow-y-auto rounded-control border border-line-strong bg-sheet py-1 shadow-menu outline-none"
        >
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

const row =
  'flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm -outline-offset-2 select-none data-disabled:cursor-default data-disabled:text-soft data-highlighted:bg-sunk md:min-h-9';

interface MenuItemProps {
  onSelect?: () => void;
  icon?: LucideIcon;
  disabled?: boolean;
  children: ReactNode;
}

export function MenuItem({ onSelect, icon: Icon, disabled, children }: MenuItemProps) {
  return (
    <Radix.Item onSelect={onSelect} disabled={disabled} className={row}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      {children}
    </Radix.Item>
  );
}

interface MenuChoiceProps {
  checked: boolean;
  onSelect: () => void;
  /** Where several can be chosen, the menu waits for the next. */
  stayOpen?: boolean;
  children: ReactNode;
}

/** One of several values, where the current one has a check mark. */
export function MenuChoice({ checked, onSelect, stayOpen = false, children }: MenuChoiceProps) {
  return (
    <Radix.CheckboxItem
      checked={checked}
      onSelect={(event) => {
        if (stayOpen) event.preventDefault();
        onSelect();
      }}
      className={row}
    >
      <Check aria-hidden className={clsx('size-4 shrink-0', !checked && 'invisible')} />
      {children}
    </Radix.CheckboxItem>
  );
}

export function MenuSeparator() {
  return <Radix.Separator className="my-1 h-px bg-line" />;
}
