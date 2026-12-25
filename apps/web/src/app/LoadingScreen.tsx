import { Placeholder } from '@/ui/Placeholder';
import { Sheet } from '@/ui/Sheet';

/** Before the first answer: the page's paper, still empty, where the screen will be. */
export function LoadingScreen() {
  return (
    <div className="mx-auto max-w-6xl px-3 pt-28 md:px-6">
      <Sheet><Placeholder /></Sheet>
    </div>
  );
}
