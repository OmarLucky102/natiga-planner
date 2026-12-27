import { useRef, useState } from 'react';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';

/**
 * A row of marks that fill up to the one pressed. Pressing the last full one empties it. It shows what was pressed at
 * once, however fast the presses come, and goes back to what is stored when the server refuses.
 */
export function useSteps(stored: number, send: (count: number) => Promise<unknown>) {
  const toast = useToast();
  const [pressed, setPressed] = useState<number>();
  const waiting = useRef(0);
  const count = pressed ?? stored;

  async function press(step: number) {
    const next = step === count ? step - 1 : step;
    setPressed(next);
    waiting.current++;
    try {
      await send(next);
    } catch (failure) {
      toast({ text: errorText(failure) });
    }
    if (--waiting.current === 0) setPressed(undefined);
  }

  return { count, press: (step: number) => void press(step) };
}
