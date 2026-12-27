import type { Task } from '@life/contract';
import { Copy } from 'lucide-react';
import type { ReactNode } from 'react';
import { useText } from '@/i18n';
import { formatTime } from '@/lib/format';

/** How deep a tear goes into the paper, in pixels. */
const DEPTH = 5;

/** The outline of a piece torn by hand. The same seed always tears the same way, so the piece fits the hole it left. */
export function tornShape(seed: string): string {
  let state = [...seed].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, 7);
  const bite = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return ((state / 2 ** 32) * DEPTH).toFixed(1);
  };
  const steps = (count: number) => Array.from({ length: count + 1 }, (_, index) => (index / count) * 100);
  const along = steps(22).map((at) => at.toFixed(1));
  const down = steps(4).slice(1, -1);
  return `polygon(${[
    ...along.map((at) => `${at}% ${bite()}px`),
    ...down.map((at) => `calc(100% - ${bite()}px) ${at}%`),
    ...along.toReversed().map((at) => `${at}% calc(100% - ${bite()}px)`),
    ...down.toReversed().map((at) => `${bite()}px ${at}%`),
  ].join(', ')})`;
}

/** A piece of paper with white fibres along its rough edge. */
export function TornPaper({ task, children }: { task: Task; children?: ReactNode }) {
  const { locale } = useText();
  return (
    <div style={{ clipPath: tornShape(task.id) }} className="bg-scrap-edge p-0.5">
      <div
        style={{ clipPath: tornShape(`${task.id} inside`) }}
        className="flex min-h-12 items-start gap-2 bg-scrap bg-[repeating-linear-gradient(transparent_0_calc(1.75rem-1px),var(--color-scrap-line)_calc(1.75rem-1px)_1.75rem)] px-4 py-2 font-hand leading-7 text-scrap-ink"
      >
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {task.plannedTime && <span className="me-2 whitespace-nowrap">{formatTime(task.plannedTime, locale)}</span>}
          <bdi>{task.title}</bdi>
        </span>
        {children}
      </div>
    </div>
  );
}

/** The torn piece that is held while a task is copied to another day. */
export function Scrap({ task }: { task: Task }) {
  const { t } = useText('sheet');
  return (
    // The shadows are on the outside: a clipped element cuts its own.
    <div className="cursor-grabbing drop-shadow-[0_10px_10px_rgb(10_18_45/0.35)]">
      <div className="drop-shadow-[0_0_0.75px_var(--line-strong)] transition ease-out starting:scale-95 starting:rotate-0 ltr:rotate-3 rtl:-rotate-3">
        <TornPaper task={task}>
          <span className="inline-flex shrink-0 items-center gap-1 text-sm leading-7 text-scrap-pen"><Copy aria-hidden className="size-3.5" />{t('drag.copy')}</span>
        </TornPaper>
      </div>
    </div>
  );
}
