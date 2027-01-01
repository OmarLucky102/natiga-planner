import { Placeholder } from '@/ui/Placeholder';
import { Sheet } from '@/ui/Sheet';

/** Before the first answer: the page's paper, still empty, where the screen will be. */
export function LoadingScreen() {
  return (
    <div className="page-frame pt-17 md:pt-24">
      <Sheet><Placeholder /></Sheet>
    </div>
  );
}
