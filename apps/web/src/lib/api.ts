import { type ErrorCode, type RequestOf, type ResponseOf, type RouteDef, type RouteName, routes, zApiError } from '@life/contract';

export class ApiFailure extends Error {
  constructor(
    readonly code: ErrorCode | 'OFFLINE',
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Parts = { params?: Record<string, unknown>; query?: Record<string, unknown>; body?: unknown };

let clockOffset = 0;
/** The server's idea of now, so a wrong phone clock cannot make a running timer jump. */
export const serverNow = () => Date.now() + clockOffset;

let onSignedOut: () => void = () => {};
/** Called when the session is over and cannot be refreshed. */
export const setSignedOutHandler = (handler: () => void) => { onSignedOut = handler; };

/** The browser refuses more than 64 KB of keepalive bodies at once. Kept well below, as it frees them a little late. */
const KEEPALIVE_LIMIT = 48 * 1024;
let keptAlive = 0;

/** Sends a change so that it still arrives when the page is closed or reloaded, as long as there is room for it. */
async function sendChange(address: string, init: RequestInit & { body?: string }): Promise<Response> {
  const size = new TextEncoder().encode(init.body).length;
  if (keptAlive + size > KEEPALIVE_LIMIT) return fetch(address, init);
  keptAlive += size;
  try {
    return await fetch(address, { ...init, keepalive: true });
  } finally {
    keptAlive -= size;
  }
}

async function send(route: RouteDef, { params = {}, query = {}, body }: Parts): Promise<Response> {
  const path = route.path.replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(String(params[key])));
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined) search.set(key, String(value));
  const sentAt = Date.now();
  let response: Response;
  try {
    response = await (route.method === 'GET' ? fetch : sendChange)(`/api${path}${search.size ? `?${search}` : ''}`, {
      method: route.method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFailure('OFFLINE', 'Could not reach the server');
  }
  const serverTime = Date.parse(response.headers.get('date') ?? '');
  // The header has whole seconds, so small differences are rounding and not a wrong clock.
  if (!Number.isNaN(serverTime)) {
    const offset = serverTime + 500 - (sentAt + Date.now()) / 2;
    clockOffset = Math.abs(offset) > 2000 ? offset : 0;
  }
  return response;
}

let refreshing: Promise<boolean> | undefined;
/** Many requests can find the access cookie expired at once; they share one refresh. */
function refreshSession(): Promise<boolean> {
  refreshing ??= send(routes.refresh, {})
    .then((response) => {
      if (response.ok) return true;
      if (response.status === 401) return false;
      throw new ApiFailure('OFFLINE', 'Could not reach the server');
    })
    .finally(() => { refreshing = undefined; });
  return refreshing;
}

/** Calls the API. `api('startTask', { params: { id } })`. Throws `ApiFailure`. */
export async function api<K extends RouteName>(
  name: K,
  ...[input]: unknown extends RequestOf<K> ? [] : [RequestOf<K>]
): Promise<ResponseOf<K>> {
  const route: RouteDef = routes[name];
  const parts = (input ?? {}) as Parts;
  let response = await send(route, parts);
  if (response.status === 401 && !route.public) {
    if (await refreshSession()) response = await send(route, parts);
    if (response.status === 401) {
      onSignedOut();
      throw new ApiFailure('UNAUTHENTICATED', 'Signed out');
    }
  }
  if (response.status === 204) return undefined as ResponseOf<K>;
  const data: unknown = await response.json().catch(() => undefined);
  if (response.ok) return data as ResponseOf<K>;
  const failure = zApiError.safeParse(data);
  // A gateway or proxy page instead of our own error format means the API itself did not answer.
  if (!failure.success) throw new ApiFailure('OFFLINE', `Unexpected answer (${response.status})`);
  throw new ApiFailure(failure.data.error.code, failure.data.error.message, failure.data.error.fields);
}
