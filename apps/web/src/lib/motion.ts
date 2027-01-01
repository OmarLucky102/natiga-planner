/* Softens what would otherwise jump. Without `animate`, or when the person wants less motion, everything just takes its place. */

const MS = 440;
/** Sets off gently and comes to rest slowly, like `--ease-out` in styles.css. */
const EASE = 'cubic-bezier(0.33, 0, 0.15, 1)';
/** Measuring more rows than this would itself be felt. */
const MOST = 150;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const canMove = (element: HTMLElement) => typeof element.animate === 'function' && typeof ResizeObserver === 'function' && !still();

/** Fades a screen in. Only its opacity, so nothing inside it that is fixed to the window moves. */
export function fadeIn(element: HTMLElement | null, from = 0): void {
  if (element && canMove(element)) element.animate({ opacity: [from, 1] }, { duration: MS, easing: EASE });
}

/** How to bring something into view after an action. */
export const gently = (): ScrollBehavior => (typeof matchMedia === 'function' && !still() ? 'smooth' : 'auto');

let restUntil = 0;
/** What was dragged by hand is already where it belongs: the lists do not move it there once more. */
export function letRest(): void {
  restUntil = performance.now() + 500;
}

/** A screen is turning into another one, which already shows softly what is new. */
function turning(): boolean {
  try {
    return document.documentElement.matches(':active-view-transition');
  } catch {
    return false;
  }
}

const rowsOf = (list: HTMLElement) => [...list.children].filter((row): row is HTMLElement => row instanceof HTMLElement);

/** When children come, go or change places: new ones fade in and the others glide from where they were. */
function glide(list: HTMLElement, withHeight: boolean): (() => void) | undefined {
  if (!canMove(list)) return undefined;
  let tops = new Map<HTMLElement, number>();
  let height = 0;
  let growing: Animation | undefined;
  // `offsetTop` is the place without any movement, so a second change in the middle of the first is measured right.
  const measure = () => {
    const rows = rowsOf(list);
    tops = new Map(rows.length > MOST ? [] : rows.map((row) => [row, row.offsetTop - (row.offsetParent === list ? 0 : list.offsetTop)]));
    height = list.offsetHeight;
  };
  const moved = new MutationObserver(() => {
    const [before, from] = [tops, height];
    growing?.cancel();
    growing = undefined;
    measure();
    if (performance.now() < restUntil || still() || tops.size === 0) return;
    for (const [row, top] of tops) {
      const old = before.get(row);
      if (old === undefined) row.animate({ opacity: [0, 1] }, { duration: MS, easing: EASE });
      else if (old !== top) row.animate({ transform: [`translateY(${old - top}px)`, 'none'] }, { duration: MS, easing: EASE });
    }
    // What is under the list follows along. Not when a whole page of rows arrives: that would be a long way.
    if (withHeight && from !== height && Math.abs(from - height) < innerHeight / 2) {
      growing = list.animate({ height: [`${from}px`, `${height}px`], overflow: ['clip', 'clip'] }, { duration: MS, easing: EASE });
    }
  });
  if (!turning()) for (const row of withHeight ? [list] : rowsOf(list)) fadeIn(row);
  const resized = new ResizeObserver(measure);
  measure();
  moved.observe(list, { childList: true });
  resized.observe(list);
  return () => {
    moved.disconnect();
    resized.disconnect();
  };
}

/** `<ul ref={smoothList}>` */
export const smoothList = (list: HTMLElement | null) => (list ? glide(list, true) : undefined);
/** For the cards of a screen, which have nothing under them. */
export const smoothCards = (sheet: HTMLElement | null) => (sheet ? glide(sheet, false) : undefined);

/**
 * `ref={fadeOut}`: when the element is taken away, however that happens, a picture of it fades where it was. The
 * element itself is gone at once, so the focus and the keyboard never wait for it.
 */
export function fadeOut(element: HTMLElement | null): (() => void) | undefined {
  if (!element || !canMove(element)) return undefined;
  return () => {
    const picture = element.cloneNode(true) as HTMLElement;
    const scrolled = element.scrollTop;
    queueMicrotask(() => {
      // In development React takes every ref away once without removing anything.
      if (element.isConnected) return;
      for (const each of [picture, ...picture.querySelectorAll('[id]')]) each.removeAttribute('id');
      picture.removeAttribute('role');
      picture.setAttribute('aria-hidden', 'true');
      picture.inert = true;
      Object.assign(picture.style, { animation: 'none', pointerEvents: 'none' });
      document.body.append(picture);
      picture.scrollTop = scrolled;
      const gone = picture.animate({ opacity: [1, 0] }, { duration: 280, easing: EASE, fill: 'forwards' });
      gone.onfinish = gone.oncancel = () => picture.remove();
    });
  };
}
