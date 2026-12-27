import { useSyncExternalStore } from 'react';
import { done, flip, hour, type Shape, stick, tear } from './soundShapes';

/** `loud` is from 0 to 1. What uses paper differs a little every time, as paper does. */
const SOUNDS = {
  tear: { shape: tear, loud: 0.5, varies: true },
  stick: { shape: stick, loud: 0.5, varies: true },
  flip: { shape: flip, loud: 0.4, varies: true },
  done: { shape: done, loud: 0.3, varies: false },
  hour: { shape: hour, loud: 0.4, varies: false },
} satisfies Record<string, { shape: Shape; loud: number; varies: boolean }>;
export type SoundName = keyof typeof SOUNDS;

/** A sound that comes later than this after its action is worse than none. */
const LATE = 400;
const KEY = 'sounds';

let context: AudioContext | undefined;
const made = new Map<SoundName, AudioBuffer>();
const listeners = new Set<() => void>();

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}
let chosen: boolean | undefined;
const isOn = () => chosen ?? saved();

/** Browsers allow sound only after a press, and take a moment to begin, so every press makes sure that it is ready. */
function prepare(): AudioContext | undefined {
  if (!isOn() || !('AudioContext' in window)) return undefined;
  context ??= new AudioContext();
  // Refused without a press: then it stays silent.
  if (context.state !== 'running') void context.resume().catch(() => {});
  return context;
}

/** Listens for presses anywhere. Returns how to stop. */
export function prepareSounds(): () => void {
  // Going down counts as a press for a mouse and a key, but for a finger only coming up does.
  const presses = ['pointerdown', 'pointerup', 'keydown'];
  for (const press of presses) window.addEventListener(press, prepare);
  return () => { for (const press of presses) window.removeEventListener(press, prepare); };
}

function start(on: AudioContext, name: SoundName) {
  const { shape, loud, varies } = SOUNDS[name];
  let buffer = made.get(name);
  if (!buffer) {
    const samples = shape(on.sampleRate);
    buffer = on.createBuffer(1, samples.length, on.sampleRate);
    buffer.copyToChannel(samples, 0);
    made.set(name, buffer);
  }
  const source = on.createBufferSource();
  const volume = on.createGain();
  source.buffer = buffer;
  source.playbackRate.value = varies ? 0.9 + Math.random() * 0.2 : 1;
  volume.gain.value = loud;
  source.connect(volume).connect(on.destination);
  source.start();
}

/** Plays a sound, unless sounds are turned off here or the browser does not allow them yet. */
export function play(name: SoundName): void {
  const on = prepare();
  if (!on) return;
  if (on.state === 'running') return start(on, name);
  const asked = Date.now();
  void on.resume().then(() => { if (on.state === 'running' && isOn() && Date.now() - asked < LATE) start(on, name); }).catch(() => {});
}

/** `const [on, setOn] = useSounds()`. Belongs to this device and not to the account. */
export function useSounds(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, isOn);
  const choose = (next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
      chosen = undefined;
    } catch {
      // Storage can be blocked; the choice then lasts until the page is closed.
      chosen = next;
    }
    for (const listener of listeners) listener();
    // So that it is known what was turned on.
    if (next) play('done');
    else void context?.suspend().catch(() => {});
  };
  return [on, choose];
}

/** Only for tests: every one starts without what the last one made. */
export function forgetSounds(): void {
  context = undefined;
  chosen = undefined;
  made.clear();
}
