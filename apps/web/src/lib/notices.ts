import { api } from './api';

/** Said on this device by the person. A browser can keep an old permission that nobody here asked for any more. */
const KEY = 'notices';
const wanted = () => {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
};
function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    /* Storage can be blocked. Notices then last until the next sign-in. */
  }
}

export const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** An iPhone only notifies from the installed app, and says nothing about it in the browser. */
export const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const bytesOf = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
const textOf = (bytes: ArrayBuffer | null | undefined) =>
  bytes ? btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';

async function current(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const tell = (device: PushSubscription) =>
  api('saveDevice', { body: { endpoint: device.endpoint, keys: { p256dh: textOf(device.getKey('p256dh')), auth: textOf(device.getKey('auth')) } } });

/** The address of this device while it gets notices, or undefined. */
export async function thisDevice(): Promise<string | undefined> {
  if (!canNotify() || Notification.permission !== 'granted' || !wanted()) return undefined;
  return (await current())?.endpoint;
}

/** Asks the person, then the browser, then tells the server. False when the person said no. */
export async function turnOn(publicKey: string): Promise<boolean> {
  // First, and before anything that takes time: browsers only ask right after a press.
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = bytesOf(publicKey);
  const before = await pushManager.getSubscription();
  const same = before && textOf(before.options.applicationServerKey) === textOf(key.buffer);
  // Made for another server key, it would never be reached.
  if (before && !same) await before.unsubscribe();
  const device = same ? before : await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await tell(device);
  remember(true);
  return true;
}

export async function turnOff(): Promise<void> {
  const device = await current();
  if (device) {
    await api('removeDevice', { body: { endpoint: device.endpoint } });
    await device.unsubscribe();
  }
  remember(false);
}

/**
 * When the app is opened: signing in again, or a new address from the browser, would otherwise end the notices without
 * a word. Nothing is asked and nothing is said when it does not work; the next opening tries again.
 */
export async function keepDevice(): Promise<void> {
  try {
    if (!canNotify() || Notification.permission !== 'granted' || !wanted()) return;
    const { publicKey } = await api('noticeSettings');
    await turnOn(publicKey);
  } catch {
    /* See above. */
  }
}

/** Follows a pressed notice to its screen while the app is open. Returns how to stop. */
export function followNotices(go: (path: string) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  const listen = ({ data }: MessageEvent<unknown>) => {
    const path = (data as { open?: unknown } | null)?.open;
    if (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')) go(path);
  };
  navigator.serviceWorker.addEventListener('message', listen);
  return () => navigator.serviceWorker.removeEventListener('message', listen);
}
