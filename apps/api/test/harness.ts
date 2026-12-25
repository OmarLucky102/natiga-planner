import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ErrorCode, type RequestOf, type ResponseOf, type RouteDef, type RouteName, routes, zApiError } from '@life/contract';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { createApp } from '../src/create-app.js';
import { type Config, loadConfig } from '../src/core/config.js';
import { Database } from '../src/core/database.js';

export const ACCOUNT = {
  email: 'me@example.test',
  password: 'correct horse battery',
  displayName: 'Me',
  locale: 'en' as const,
  timeZone: 'Africa/Cairo',
};

/** A browser: keeps cookies, and checks every answer against the contract. */
export class TestClient {
  cookies = new Map<string, string>();
  headers: Record<string, string> = {};
  constructor(private readonly baseUrl: string) {}

  async raw(name: RouteName, input: { params?: unknown; query?: unknown; body?: unknown } = {}): Promise<Response> {
    const route: RouteDef = routes[name];
    const params = (input.params ?? {}) as Record<string, string>;
    const path = route.path.replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(String(params[key])));
    const query = new URLSearchParams(Object.entries((input.query ?? {}) as object).map(([k, v]) => [k, String(v)]));
    const response = await fetch(`${this.baseUrl}/api${path}${query.size ? `?${query}` : ''}`, {
      method: route.method,
      headers: {
        ...(input.body === undefined ? {} : { 'content-type': 'application/json' }),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...this.headers,
      },
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair = '', ...attributes] = line.split('; ');
      const at = pair.indexOf('=');
      const expired = attributes.some((a) => /^expires=/i.test(a) && Date.parse(a.slice(8)) <= Date.now());
      if (expired) this.cookies.delete(pair.slice(0, at));
      else this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }

  /** Calls a route that must succeed with the status the contract promises. */
  async ok<K extends RouteName>(name: K, ...[input]: unknown extends RequestOf<K> ? [] : [RequestOf<K>]): Promise<ResponseOf<K>> {
    const response = await this.raw(name, input as object);
    const route: RouteDef = routes[name];
    const text = await response.text();
    if (response.status !== route.status) throw new Error(`${name}: expected ${route.status}, got ${response.status} ${text}`);
    return (route.response ? route.response.parse(JSON.parse(text)) : undefined) as ResponseOf<K>;
  }

  /** Calls a route that must fail, and returns the error code. */
  async fail(name: RouteName, input: { params?: unknown; query?: unknown; body?: unknown } = {}): Promise<ErrorCode> {
    const response = await this.raw(name, input);
    if (response.ok) throw new Error(`${name}: expected an error, got ${response.status}`);
    return zApiError.parse(await response.json()).error.code;
  }
}

export interface TestServer {
  url: string;
  database: Database;
  client: TestClient;
  newClient(): TestClient;
  close(): Promise<void>;
}

/** A real server on a free port with its own empty database file. */
export async function startServer(overrides: Partial<Config> = {}): Promise<TestServer> {
  const file = join(process.env.LIFE_TEST_DATA!, `${randomUUID()}.db`).replaceAll('\\', '/');
  const base = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: `file:${file}`,
    JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
  });
  const app = await createApp({ ...base, ...overrides }, { quiet: true });
  const database = app.get(Database);
  await database.client.execute('pragma journal_mode = wal');
  await migrate(drizzle(database.client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  await app.listen(0, '127.0.0.1');
  const url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  return {
    url,
    database,
    client: new TestClient(url),
    newClient: () => new TestClient(url),
    close: () => app.close(),
  };
}

/** A server with the account created and signed in. */
export async function startSignedIn(overrides: Partial<Config> = {}): Promise<TestServer> {
  const server = await startServer(overrides);
  await server.client.ok('register', { body: ACCOUNT });
  return server;
}
