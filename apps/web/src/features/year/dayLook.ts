import { dayLevel, type DaySummary } from '@life/contract';

type Tone = 'shade1' | 'shade2' | 'shade3' | 'shade4' | 'missed' | 'rest' | 'open' | 'future';

/** How a day reads at a glance. Any work at all is at least the lightest shade. */
export function dayTone({ state, trackedSeconds, doneCount }: DaySummary): Tone {
  if (state !== 'active') return state;
  return (['shade1', 'shade1', 'shade2', 'shade3', 'shade4'] as const)[dayLevel(trackedSeconds, doneCount)];
}

/** A cell, with the color for a day number on it: large and bold, because shades 2 and 3 are not enough for small text. */
export const CELL_LOOK: Record<Tone, string> = {
  shade1: 'bg-shade-1 text-ink',
  shade2: 'bg-shade-2 text-ink',
  shade3: 'bg-shade-3 text-on-ink',
  shade4: 'bg-shade-4 text-on-ink',
  missed: 'border-2 border-red text-red',
  rest: 'border border-line bg-sunk text-soft',
  open: 'border-2 border-ink text-ink',
  future: 'border border-line text-soft',
};

/** The same day as a few pixels of a drawing. */
export const DOT_LOOK: Record<Tone, string> = {
  shade1: 'fill-shade-1 stroke-shade-1',
  shade2: 'fill-shade-2 stroke-shade-2',
  shade3: 'fill-shade-3 stroke-shade-3',
  shade4: 'fill-shade-4 stroke-shade-4',
  missed: 'fill-none stroke-red',
  rest: 'fill-sunk stroke-line',
  open: 'fill-none stroke-ink',
  future: 'fill-none stroke-line',
};
