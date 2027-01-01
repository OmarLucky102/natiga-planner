import { type RequestOf, type ResponseOf, type RouteDef, type RouteName, routes, type Task, type User } from '@life/contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, type RouteObject, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { setLocale } from '@/i18n';
import { ApiFailure } from '@/lib/api';
import { forgetSounds, type SoundName } from '@/lib/sounds';
import * as shapes from '@/lib/soundShapes';
import type { Shape } from '@/lib/soundShapes';
import { ToastProvider } from '@/ui/Toasts';
import { appRoutes } from './routes';
import { SessionContext } from './session';

/* Support for tests of screens. Never imported by the app itself. */

const unanswered: string[] = [];

beforeEach(() => {
  setLocale('ar');
  // Missing in jsdom, needed by the menus.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  window.scrollTo = () => {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  forgetSounds();
  expect(unanswered.splice(0), 'requests without an answer in fakeApi').toEqual([]);
});

const someNotices = { appointments: true, morning: true, timer: true, reminders: true, morningTime: '08:00', publicKey: 'BA', checkedAt: null };

type Answer<K extends RouteName> = ResponseOf<K> | ApiFailure | Promise<ResponseOf<K> | ApiFailure>;
type Answers = { [K in RouteName]?: Answer<K> | ((request: RequestOf<K>) => Answer<K>) };
interface Call { name: RouteName; params: Record<string, string>; query: Record<string, string>; body: unknown }

/** An answer that refuses. `refuse('OFFLINE')` breaks the connection. */
export const refuse = (code: ApiFailure['code'], fields?: Record<string, string>) => new ApiFailure(code, code, fields);

/**
 * Answers requests at the network edge, so `api.ts` and `data.ts` run for real. Change `answers` during a test to
 * change what the server says next. `calls(name)` lists what was asked. A request without an answer fails the test.
 */
export function fakeApi(answers: Answers) {
  const made: Call[] = [];
  const known: Answers = { me: aUser(), listIdeas: { ideas: [], more: false }, noticeSettings: someNotices, ...answers };

  vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address, 'http://test');
    const call = recognize(url, init);
    if (!call || !(call.name in known)) {
      unanswered.push(`${init.method} ${address}`);
      throw new TypeError('Failed to fetch');
    }
    made.push(call);
    const answer: unknown = known[call.name];
    const result: unknown = await (typeof answer === 'function' ? answer(call) : answer);
    if (result instanceof ApiFailure) {
      if (result.code === 'OFFLINE') throw new TypeError('Failed to fetch');
      const signedOut = result.code === 'UNAUTHENTICATED' || result.code === 'INVALID_CREDENTIALS';
      return Response.json(
        { error: { code: result.code, message: result.message, fields: result.fields } },
        { status: signedOut ? 401 : 400 },
      );
    }
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  });

  return { answers: known, calls: (name: RouteName) => made.filter((call) => call.name === name) };
}

/** Gives the test an ear: the names of the sounds that were played, in order. Tell them apart by their length. */
export function hear(): SoundName[] {
  const heard: SoundName[] = [];
  const rate = 8000;
  const names = new Map(Object.entries(shapes).flatMap(([name, shape]) => (name === 'tickTimes' ? [] : [[(shape as Shape)(rate).length, name as SoundName]])));
  class Ear {
    state = 'running';
    sampleRate = rate;
    destination = {};
    resume = () => Promise.resolve();
    suspend = () => Promise.resolve();
    createBuffer = (_channels: number, length: number) => ({ length, copyToChannel() {} });
    createGain = () => ({ gain: {}, connect: (next: unknown) => next });
    createBufferSource = () => ({
      buffer: undefined as { length: number } | undefined,
      playbackRate: {},
      connect: (next: unknown) => next,
      start() { heard.push(names.get(this.buffer?.length ?? 0) ?? ('unknown' as SoundName)); },
    });
  }
  vi.stubGlobal('AudioContext', Ear);
  return heard;
}

function recognize(url: URL, init: RequestInit): Call | undefined {
  const path = url.pathname.replace(/^\/api/, '');
  for (const [name, route] of Object.entries(routes) as [RouteName, RouteDef][]) {
    if (route.method !== init.method) continue;
    const found = new RegExp(`^${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`).exec(path);
    if (!found) continue;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    return { name, params: { ...found.groups }, query: Object.fromEntries(url.searchParams), body };
  }
  return undefined;
}

function renderRoutes(children: RouteObject[], path: string) {
  const router = createMemoryRouter(children, { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return { ...view, router };
}

/** The whole app at an address, gate and shell included. */
export const renderApp = (path: string, children = appRoutes) => renderRoutes(children, path);

interface ScreenOptions {
  /** The address it is opened at. */
  path?: string;
  /** The pattern from the router, for a screen that reads `useParams`. */
  route?: string;
  user?: User;
}

/** One screen or component for a signed-in user, without the shell. Links lead away to an empty page. */
export function renderScreen(screen: ReactNode, { path = '/', route = '/', user = aUser() }: ScreenOptions = {}) {
  const element = <SessionContext value={{ user, leave: () => {} }}>{screen}</SessionContext>;
  return renderRoutes([{ path: route, element }, { path: '*', element: null }], path);
}

export const aUser = (parts: Partial<User> = {}): User => ({
  id: '00000000-0000-4000-8000-000000000001',
  email: 'me@example.com',
  displayName: 'سلمى',
  locale: 'ar',
  timeZone: 'Africa/Cairo',
  weekStart: 6,
  dayMinutes: 300,
  payDay: 26,
  ...parts,
});

export const anId = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;

/** An open task without a day in the inbox project. */
export const aTask = (parts: Partial<Task> = {}): Task => ({
  id: anId(1),
  title: 'ادفع فاتورة النت',
  url: null,
  hasNote: false,
  project: { id: anId(900), name: 'متفرقات', kind: 'project', isInbox: true, color: 'slate' },
  plannedDate: null,
  plannedTime: null,
  plannedMinutes: null,
  position: 1,
  priority: 'normal',
  labels: [],
  repeat: null,
  status: 'todo',
  completedAt: null,
  trackedSeconds: 0,
  runningSince: null,
  postponedCount: 0,
  ...parts,
});
