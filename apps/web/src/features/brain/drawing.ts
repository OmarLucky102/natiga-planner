import type { BrainDot } from '@life/contract';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3-force';
import { type DotKind, keyOf } from './dots';

/** A dot with its place on the map, which has its own measure: `View` turns it into pixels. */
export interface PlacedDot extends SimulationNodeDatum {
  key: string;
  kind: DotKind;
  name: string;
  color: BrainDot['color'];
  done: boolean;
  radius: number;
  x: number;
  y: number;
}
export interface View { x: number; y: number; scale: number }

const SIZE: Record<DotKind, number> = { idea: 5, task: 3.5, project: 9, course: 9, label: 6.5, day: 4, week: 6 };
const ALWAYS_NAMED = new Set<DotKind>(['project', 'course', 'label']);

/** Gives every dot a place: linked dots pull each other, all others push. Dots that were there before start from where they were. */
export function placeDots(dots: BrainDot[], links: [number, number][], nameOf: (dot: BrainDot) => string, before: Map<string, { x: number; y: number }>, tall: boolean) {
  const degree = new Array<number>(dots.length).fill(0);
  for (const [a, b] of links) {
    degree[a]!++;
    degree[b]!++;
  }
  const placed = dots.map((dot, index): PlacedDot => {
    const key = keyOf(dot);
    // The more it is linked, the bigger it is.
    const radius = SIZE[dot.kind] + Math.min(8, Math.sqrt(degree[index]!) * (dot.kind === 'task' ? 0.5 : 1.1));
    // Without a place the library gives it one, the same every time.
    const known = (before.get(key) ?? {}) as { x: number; y: number };
    return { ...known, key, kind: dot.kind, name: nameOf(dot), color: dot.color, done: dot.done, radius };
  });
  const simulation = forceSimulation(placed)
    .force('link', forceLink(links.map(([source, target]) => ({ source, target }))).distance(34))
    .force('push', forceManyBody().strength(-70).distanceMax(400))
    // Pulled together most across the short side of the map, so that it fills a phone as well as a wide screen.
    .force('x', forceX(0).strength(tall ? 0.13 : 0.05))
    .force('y', forceY(0).strength(tall ? 0.05 : 0.07))
    .force('apart', forceCollide<PlacedDot>((dot) => dot.radius + 3))
    .alpha(before.size > 0 ? 0.3 : 1)
    .stop();
  return { placed, simulation: simulation as Simulation<PlacedDot, undefined> };
}

/** The view in which everything shown fits. */
export function fitView(dots: PlacedDot[], width: number, height: number): View {
  if (dots.length === 0) return { x: 0, y: 0, scale: 1 };
  const xs = dots.map((dot) => dot.x);
  const ys = dots.map((dot) => dot.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const edge = Math.min(90, width * 0.14);
  const scale = Math.min(1.6, (width - edge) / Math.max(1, right - left), (height - 90) / Math.max(1, bottom - top));
  return { x: (left + right) / 2, y: (top + bottom) / 2, scale: Math.max(MIN_SCALE, scale) };
}
export const MIN_SCALE = 0.15;
export const MAX_SCALE = 5;

export const toScreen = (dot: { x: number; y: number }, view: View, width: number, height: number) => ({
  x: (dot.x - view.x) * view.scale + width / 2,
  y: (dot.y - view.y) * view.scale + height / 2,
});

/** Dots shrink less than the map does, so that they can still be seen and hit from far away. */
const drawnRadius = (dot: PlacedDot, { scale }: View) => dot.radius * Math.max(0.45, Math.min(2, Math.sqrt(scale)));

interface Scene {
  dots: PlacedDot[];
  links: [number, number][];
  isShown: (dot: PlacedDot) => boolean;
  view: View;
  /** The chosen dot, and all that stands out with it. Everything else fades. */
  chosen?: string;
  lit?: Set<string>;
  hovered?: string;
  rtl: boolean;
}

export function drawMap(canvas: HTMLCanvasElement, { dots, links, isShown, view, chosen, lit, hovered, rtl }: Scene) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { clientWidth: width, clientHeight: height } = canvas;
  const sharp = canvas.width / Math.max(1, width);
  const style = getComputedStyle(canvas);
  const colors = new Map<string, string>();
  const color = (name: string) => {
    const known = colors.get(name) ?? style.getPropertyValue(`--${name}`).trim();
    colors.set(name, known);
    return known;
  };
  context.setTransform(sharp, 0, 0, sharp, 0, 0);
  context.clearRect(0, 0, width, height);
  const at = dots.map((dot) => toScreen(dot, view, width, height));
  const shown = dots.map(isShown);
  const isLit = (dot: PlacedDot) => !lit || lit.has(dot.key);

  // Links under the dots, those that stand out last.
  for (const bright of [false, true]) {
    context.beginPath();
    for (const [a, b] of links) {
      if (!shown[a] || !shown[b]) continue;
      const stands = chosen !== undefined && (dots[a]!.key === chosen || dots[b]!.key === chosen);
      if (stands !== bright) continue;
      context.moveTo(at[a]!.x, at[a]!.y);
      context.lineTo(at[b]!.x, at[b]!.y);
    }
    context.globalAlpha = bright ? 1 : lit ? 0.25 : 0.75;
    context.strokeStyle = color(bright ? 'pen' : 'line-strong');
    context.lineWidth = bright ? 1.75 : 0.75;
    context.stroke();
  }

  dots.forEach((dot, index) => {
    if (!shown[index]) return;
    const { x, y } = at[index]!;
    const radius = drawnRadius(dot, view);
    if (x < -radius || y < -radius || x > width + radius || y > height + radius) return;
    context.globalAlpha = isLit(dot) ? 1 : 0.2;
    context.lineWidth = 1.5;
    shape(context, dot.kind, x, y, radius);
    const area = color(`area-${dot.color ?? 'slate'}`);
    const [fill, edge] = {
      idea: [color('marker'), color('pen')],
      task: dot.done ? [color('green'), color('green')] : [color('sheet'), color('line-strong')],
      project: [area, undefined],
      course: [area, undefined],
      label: [area, undefined],
      day: [color('soft'), undefined],
      week: [color('sheet'), color('soft')],
    }[dot.kind];
    context.fillStyle = fill!;
    context.fill();
    if (edge) {
      context.strokeStyle = edge;
      context.stroke();
    }
    if (dot.key === chosen || dot.key === hovered) {
      context.beginPath();
      context.arc(x, y, radius + 4, 0, Math.PI * 2);
      context.strokeStyle = color('pen');
      context.lineWidth = 2;
      context.stroke();
    }
  });

  // Names over everything. The important ones take their room first, and one that would cover another is left out.
  context.direction = rtl ? 'rtl' : 'ltr';
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.lineJoin = 'round';
  const weight = (dot: PlacedDot) => (dot.key === hovered ? 1000 : 0) + (dot.key === chosen ? 500 : 0) + (lit?.has(dot.key) ? 100 : 0) + (ALWAYS_NAMED.has(dot.kind) ? 50 : 0) + dot.radius;
  const named = dots
    .map((dot, index) => ({ dot, place: at[index]!, shown: shown[index] }))
    .filter(({ dot, place, shown: there }) => {
      if (!there || place.x < 0 || place.y < 0 || place.x > width || place.y > height) return false;
      if (dot.key === hovered || dot.key === chosen) return true;
      if (lit) return lit.has(dot.key);
      return ALWAYS_NAMED.has(dot.kind) || view.scale > (dot.kind === 'idea' ? 0.9 : 1.8);
    })
    .sort((a, b) => weight(b.dot) - weight(a.dot));
  const taken: { left: number; right: number; top: number }[] = [];
  for (const { dot, place } of named) {
    const big = ALWAYS_NAMED.has(dot.kind) || dot.key === chosen;
    context.font = `${big ? 600 : 400} ${big ? 13 : 12}px ${style.fontFamily}`;
    const letters = [...dot.name];
    const text = letters.length > 28 ? `${letters.slice(0, 27).join('')}…` : dot.name;
    const half = context.measureText(text).width / 2 + 3;
    const top = place.y + drawnRadius(dot, view) + 3;
    const box = { left: place.x - half, right: place.x + half, top };
    if (taken.some((other) => box.left < other.right && box.right > other.left && Math.abs(box.top - other.top) < 17)) continue;
    taken.push(box);
    context.globalAlpha = 1;
    context.strokeStyle = color('sheet');
    context.lineWidth = 4;
    context.strokeText(text, place.x, top);
    context.fillStyle = color(big ? 'ink' : 'soft');
    context.fillText(text, place.x, top);
  }
  context.globalAlpha = 1;
}

function shape(context: CanvasRenderingContext2D, kind: DotKind, x: number, y: number, radius: number) {
  context.beginPath();
  if (kind === 'course') context.roundRect(x - radius * 0.9, y - radius * 0.9, radius * 1.8, radius * 1.8, radius * 0.4);
  else if (kind === 'day' || kind === 'week') context.rect(x - radius * 0.85, y - radius * 0.85, radius * 1.7, radius * 1.7);
  else if (kind === 'label') {
    context.moveTo(x, y - radius * 1.2);
    context.lineTo(x + radius * 1.2, y);
    context.lineTo(x, y + radius * 1.2);
    context.lineTo(x - radius * 1.2, y);
    context.closePath();
  } else context.arc(x, y, radius, 0, Math.PI * 2);
}

/** The nearest dot within reach of a finger or the mouse. */
export function dotAt(dots: PlacedDot[], isShown: (dot: PlacedDot) => boolean, view: View, canvas: HTMLCanvasElement, x: number, y: number, reach: number): PlacedDot | undefined {
  let nearest: PlacedDot | undefined;
  let least = Infinity;
  for (const dot of dots) {
    if (!isShown(dot)) continue;
    const place = toScreen(dot, view, canvas.clientWidth, canvas.clientHeight);
    const gap = Math.hypot(place.x - x, place.y - y) - drawnRadius(dot, view);
    if (gap < least && gap <= reach) {
      nearest = dot;
      least = gap;
    }
  }
  return nearest;
}
