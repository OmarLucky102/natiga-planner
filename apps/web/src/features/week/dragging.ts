import { type CollisionDetection, type KeyboardCoordinateGetter, pointerWithin } from '@dnd-kit/core';

/** The day under the pointer. With the keyboard there is no pointer, and the top of the dragged row stands in for it. */
export const dayUnder: CollisionDetection = (args) => {
  const { left, top, width } = args.collisionRect;
  return pointerWithin({ ...args, pointerCoordinates: args.pointerCoordinates ?? { x: left + width / 2, y: top } });
};

/** Arrow keys go straight to the next or previous day that takes the task, in reading direction. */
export const dayByDay = (rightToLeft: boolean): KeyboardCoordinateGetter => (event, { context }) => {
  const steps: Record<string, number | undefined> = {
    ArrowDown: 1,
    ArrowUp: -1,
    ArrowLeft: rightToLeft ? 1 : -1,
    ArrowRight: rightToLeft ? -1 : 1,
  };
  const step = steps[event.code];
  if (step === undefined) return undefined;
  event.preventDefault();

  // Days are known by their dates, which sort as text.
  const days = context.droppableContainers.getEnabled().map(({ id }) => String(id)).sort();
  const at = context.over ? days.indexOf(String(context.over.id)) : -1;
  const target = context.droppableRects.get((at === -1 ? days[0] : days[at + step]) ?? '');
  if (!target || !context.collisionRect) return undefined;
  return { x: target.left + (target.width - context.collisionRect.width) / 2, y: target.top + 1 };
};
