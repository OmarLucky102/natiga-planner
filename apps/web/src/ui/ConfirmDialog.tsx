import type { RefObject } from 'react';
import { useText } from '@/i18n';
import { Button } from './Button';
import { Dialog, DialogActions } from './Dialog';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will happen, including what cannot be undone. */
  text: string;
  /** Says what the button does: "Delete", not "OK". */
  confirmLabel: string;
  onConfirm: () => void;
  /** `danger` for what cannot be undone. */
  look?: 'primary' | 'danger';
  busy?: boolean;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** Stays open until the caller closes it, so a refused request can be tried again. */
export function ConfirmDialog({ text, confirmLabel, onConfirm, look = 'danger', busy, ...dialog }: ConfirmDialogProps) {
  const { t } = useText();
  return (
    <Dialog {...dialog} description={text}>
      <DialogActions>
        <Button onClick={() => dialog.onOpenChange(false)}>{t('cancel')}</Button>
        <Button look={look} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
