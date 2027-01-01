import type { Brain } from '@life/contract';
import { Maximize, Minus, Plus } from 'lucide-react';
import { type PointerEvent, useEffect, useEffectEvent, useRef } from 'react';
import { useText } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { dotAt, drawMap, fitView, MAX_SCALE, MIN_SCALE, type PlacedDot, placeDots, toScreen, type View } from './drawing';
import { type DotKind, useDotName } from './dots';

interface BrainMapProps {
  brain: Brain;
  hidden: Set<DotKind>;
  /** The key of the chosen dot, and all that stands out with it. */
  chosen?: string;
  lit?: Set<string>;
  onChoose: (key: string | undefined) => void;
}

/** More than this between pressing and letting go is moving the map, not pressing a dot. */
const STILL = 6;
const limited = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/**
 * The dots and their links. It is moved with a finger or the mouse, and zoomed with two fingers, with Ctrl and the wheel,
 * or with its buttons; the wheel alone scrolls the page. For a keyboard and a screen reader the search and the list beside it do the same.
 */
export function BrainMap({ brain, hidden, chosen, lit, onChoose }: BrainMapProps) {
  const { t, locale } = useText('brain');
  const nameOf = useDotName();
  const canvas = useRef<HTMLCanvasElement>(null);
  const dots = useRef<PlacedDot[]>([]);
  const view = useRef<View>({ x: 0, y: 0, scale: 1 });
  /** Until the person moves the map, it keeps everything in sight. */
  const moved = useRef(false);
  const hovered = useRef<string>(undefined);
  const frame = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number; still: boolean }>(undefined);

  const isShown = (dot: PlacedDot) => !hidden.has(dot.kind);
  const fit = () => {
    const box = canvas.current;
    if (box) view.current = fitView(dots.current.filter(isShown), box.clientWidth, box.clientHeight);
  };
  const draw = useEffectEvent(() => {
    frame.current = 0;
    const box = canvas.current;
    if (!box) return;
    if (!moved.current) fit();
    drawMap(box, { dots: dots.current, links: brain.links, isShown, view: view.current, chosen, lit, hovered: hovered.current, rtl: locale === 'ar' });
  });
  /** Once before the next paint, however often it is asked for. */
  const redraw = useRef(() => {});
  useEffect(() => {
    redraw.current = () => { frame.current ||= requestAnimationFrame(() => draw()); };
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  const place = useEffectEvent(() => {
    const before = new Map(dots.current.map(({ key, x, y }) => [key, { x, y }]));
    const box = canvas.current;
    const tall = box !== null && box.clientHeight > box.clientWidth;
    const { placed, simulation } = placeDots(brain.dots, brain.links, nameOf, before, tall);
    dots.current = placed;
    return simulation;
  });
  // The dots find their places before the eyes of the person, or at once for someone who wants less motion.
  useEffect(() => {
    const simulation = place();
    simulation.tick(matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 40);
    let next = 0;
    const settle = () => {
      simulation.tick(2);
      draw();
      if (simulation.alpha() > simulation.alphaMin()) next = requestAnimationFrame(settle);
    };
    settle();
    return () => cancelAnimationFrame(next);
  }, [brain, locale]);

  useEffect(() => { redraw.current(); }, [hidden, chosen, lit]);

  // Something chosen from the list, or from another screen, can be out of sight.
  const bringIntoView = useEffectEvent(() => {
    const box = canvas.current;
    const dot = dots.current.find(({ key }) => key === chosen);
    if (!box || !dot) return;
    const at = toScreen(dot, view.current, box.clientWidth, box.clientHeight);
    if (at.x > 30 && at.y > 30 && at.x < box.clientWidth - 30 && at.y < box.clientHeight - 30) return;
    moved.current = true;
    view.current = { ...view.current, x: dot.x, y: dot.y };
    redraw.current();
  });
  useEffect(() => { bringIntoView(); }, [chosen]);

  /** Keeps the point under the fingers or the mouse where it is. */
  function zoom(by: number, x?: number, y?: number) {
    const box = canvas.current;
    if (!box) return;
    const fromMiddle = { x: (x ?? box.clientWidth / 2) - box.clientWidth / 2, y: (y ?? box.clientHeight / 2) - box.clientHeight / 2 };
    const { scale } = view.current;
    const next = limited(scale * by);
    view.current = { x: view.current.x + fromMiddle.x / scale - fromMiddle.x / next, y: view.current.y + fromMiddle.y / scale - fromMiddle.y / next, scale: next };
    moved.current = true;
    redraw.current();
  }
  const wheel = useEffectEvent((event: WheelEvent) => {
    // A pinch on a touchpad arrives as the wheel with Ctrl.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * 0.01), event.offsetX, event.offsetY);
  });

  useEffect(() => {
    const box = canvas.current;
    if (!box) return;
    const resize = () => {
      const sharp = Math.min(3, window.devicePixelRatio || 1);
      box.width = Math.round(box.clientWidth * sharp);
      box.height = Math.round(box.clientHeight * sharp);
      // At once: changing its size wiped the drawing.
      draw();
    };
    const turn = (event: WheelEvent) => wheel(event);
    const sizes = new ResizeObserver(resize);
    sizes.observe(box);
    const theme = new MutationObserver(() => redraw.current());
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    box.addEventListener('wheel', turn, { passive: false });
    resize();
    void document.fonts?.ready.then(() => redraw.current());
    return () => {
      sizes.disconnect();
      theme.disconnect();
      box.removeEventListener('wheel', turn);
    };
  }, []);

  const placeOf = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const dotUnder = (event: PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = placeOf(event);
    return dotAt(dots.current, isShown, view.current, event.currentTarget, x, y, event.pointerType === 'mouse' ? 5 : 16);
  };

  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = placeOf(event);
    pointers.current.set(event.pointerId, at);
    press.current = { ...at, still: pointers.current.size === 1 };
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const last = pointers.current.get(event.pointerId);
    if (!last) {
      const over = dotUnder(event)?.key;
      event.currentTarget.style.cursor = over ? 'pointer' : 'grab';
      if (over !== hovered.current) {
        hovered.current = over;
        redraw.current();
      }
      return;
    }
    const at = placeOf(event);
    if (press.current?.still && Math.hypot(at.x - press.current.x, at.y - press.current.y) < STILL) return;
    if (press.current) press.current.still = false;
    const others = [...pointers.current].filter(([id]) => id !== event.pointerId).map(([, place]) => place);
    pointers.current.set(event.pointerId, at);
    const other = others[0];
    const steps = other ? 2 : 1;
    const { scale } = view.current;
    // With two fingers each moves the middle half as far.
    view.current = { ...view.current, x: view.current.x - (at.x - last.x) / scale / steps, y: view.current.y - (at.y - last.y) / scale / steps };
    moved.current = true;
    if (other) zoom(Math.hypot(at.x - other.x, at.y - other.y) / Math.max(1, Math.hypot(last.x - other.x, last.y - other.y)), (at.x + other.x) / 2, (at.y + other.y) / 2);
    event.currentTarget.style.cursor = 'grabbing';
    redraw.current();
  }

  function up(event: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (press.current?.still && event.type === 'pointerup') onChoose(dotUnder(event)?.key);
    press.current = undefined;
    event.currentTarget.style.cursor = 'grab';
  }

  return (
    <div className="relative">
      <canvas
        ref={canvas}
        role="img"
        aria-label={t('map', { dots: brain.dots.length, links: brain.links.length })}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => {
          if (hovered.current === undefined) return;
          hovered.current = undefined;
          redraw.current();
        }}
        className="block h-[55svh] min-h-72 w-full touch-none md:h-[62svh]"
      />
      <div className="absolute start-2 bottom-2 flex rounded-control border border-line bg-sheet">
        <IconButton icon={Plus} label={t('zoomIn')} onClick={() => zoom(1.4)} />
        <IconButton icon={Minus} label={t('zoomOut')} onClick={() => zoom(1 / 1.4)} />
        <IconButton
          icon={Maximize}
          label={t('fit')}
          onClick={() => {
            moved.current = false;
            redraw.current();
          }}
        />
      </div>
    </div>
  );
}
