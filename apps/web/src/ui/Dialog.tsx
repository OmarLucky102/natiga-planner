import * as Radix from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { useText } from '@/i18n';
import { fadeOut } from '@/lib/motion';
import { IconButton } from './IconButton';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One or two sentences under the title, read out when the dialog opens. */
  description?: string;
  children: ReactNode;
  /** Gets the focus after closing. Needed when what opened the dialog is gone by then: an item of a menu, a deleted row. */
  returnFocus?: RefObject<HTMLElement | null>;
}

/** A sheet from the bottom on phones, in the middle from 640px. */
export function Dialog({ open, onOpenChange, title, description, children, returnFocus }: DialogProps) {
  const { t } = useText();
  const opener = useRef<HTMLElement>(null);
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay ref={fadeOut} className="fixed inset-0 z-40 bg-ink/35 dark:bg-wall/80 animate-appear" />
        <Radix.Content
          ref={fadeOut}
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(event) => {
            // Radix would choose the first button, which is Close: a space would shut the dialog.
            event.preventDefault();
            const content = event.currentTarget as HTMLElement;
            (content.querySelector<HTMLElement>('input:not([type="radio"]), select, textarea') ?? content).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (returnFocus?.current ?? opener.current)?.focus();
          }}
          className="fixed inset-x-0 bottom-0 z-40 max-h-[88dvh] overflow-y-auto rounded-t-card border-t border-line bg-sheet px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none animate-rise sm:inset-0 sm:m-auto sm:h-fit sm:w-full sm:max-w-md sm:rounded-card sm:border sm:px-6 sm:pb-6"
        >
          <Opener remember={opener} />
          <div className="mb-3 flex items-start justify-between gap-3">
            <Radix.Title className="pt-1 text-xl leading-snug font-bold"><bdi>{title}</bdi></Radix.Title>
            <Radix.Close asChild><IconButton icon={X} label={t('close')} className="-me-2" /></Radix.Close>
          </div>
          {description && <Radix.Description className="mb-4 text-soft">{description}</Radix.Description>}
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

/** Remembers what had the focus while the dialog is first rendered: in an effect, a field with `autoFocus` has it already. */
function Opener({ remember }: { remember: RefObject<HTMLElement | null> }) {
  useState(() => {
    remember.current = document.activeElement as HTMLElement | null;
  });
  return null;
}

/** The row of buttons at the end of a dialog: Cancel first, then the action. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap justify-end gap-2">{children}</div>;
}
