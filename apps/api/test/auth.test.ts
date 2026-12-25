import { createHmac } from 'node:crypto';
import { type RouteDef, routes, zUser } from '@life/contract';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../src/core/config.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { areas, authAttempts, authSessions, projects, users } from '../src/db/schema.js';
import { ACCOUNT, startServer, startSignedIn, type TestClient, type TestServer } from './harness.js';

// Keeps the real functions and counts their calls.
vi.mock('../src/auth/password.js', { spy: true });

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
const SETUP_CODE = 'open sesame please';
const CREDENTIALS = { email: ACCOUNT.email, password: ACCOUNT.password };
const WRONG = { ...CREDENTIALS, password: 'wrong horse battery' };

let server: TestServer;
const start = async (overrides?: Partial<Config>) => { server = await startServer(overrides); };
const startWithAccount = async (overrides?: Partial<Config>) => { server = await startSignedIn(overrides); };

/** A second browser signed in to the same account. */
async function otherDevice(): Promise<TestClient> {
  const client = server.newClient();
  await client.ok('login', { body: CREDENTIALS });
  return client;
}

/** A second browser holding the same cookies: another tab, or someone who copied them. */
function copyOf(client: TestClient): TestClient {
  const copy = server.newClient();
  copy.cookies = new Map(client.cookies);
  return copy;
}

const refreshCookie = (client: TestClient) => client.cookies.get('lm_refresh') ?? '';
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const statuses = (responses: Response[]) => responses.map((r) => r.status).sort();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-05T10:00:00Z') });
  vi.clearAllMocks();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

describe('the first account', () => {
  it('is created signed in, and closes registration', async () => {
    await start();
    expect(await server.client.ok('authStatus')).toEqual({ registrationOpen: true, setupCodeRequired: false });
    const user = await server.client.ok('register', { body: { ...ACCOUNT, email: '  Me@Example.TEST ' } });
    expect(user).toMatchObject({ email: 'me@example.test', displayName: 'Me', locale: 'en', timeZone: 'Africa/Cairo', weekStart: 6 });
    expect(await server.client.ok('me')).toEqual(user);
    expect(await server.newClient().ok('authStatus')).toEqual({ registrationOpen: false, setupCodeRequired: false });
  });

  it('refuses a second one, without hashing its password', async () => {
    await startWithAccount();
    vi.clearAllMocks();
    const stranger = server.newClient();
    expect(await stranger.fail('register', { body: { ...ACCOUNT, email: 'you@example.test' } })).toBe('REGISTRATION_CLOSED');
    expect(stranger.cookies.size).toBe(0);
    expect(hashPassword).not.toHaveBeenCalled();
    expect(await server.database.db.select().from(users)).toHaveLength(1);
  });

  it('lets only one of two registrations at the same moment through', async () => {
    await start();
    const attempts = ['a@example.test', 'b@example.test'].map((email) => server.newClient().raw('register', { body: { ...ACCOUNT, email } }));
    expect(statuses(await Promise.all(attempts))).toEqual([201, 403]);
    // Both got past the first check, so it was the transaction that decided.
    expect(hashPassword).toHaveBeenCalledTimes(2);
    const { db } = server.database;
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(areas)).toHaveLength(4);
    expect(await db.select().from(projects)).toHaveLength(1);
    expect(await db.select().from(authSessions)).toHaveLength(1);
  });

  it.each([
    ['ar' as const, ['شخصي', 'شغل', 'تعلّم', 'صحة'], 'متفرقات'],
    ['en' as const, ['Personal', 'Work', 'Learning', 'Health'], 'Miscellaneous'],
  ])('starts with areas and an inbox in its language (%s)', async (locale, names, inbox) => {
    await start();
    const user = await server.client.ok('register', { body: { ...ACCOUNT, locale } });
    const rows = await server.database.db.select().from(areas).orderBy(asc(areas.sortOrder));
    expect(rows.map((a) => [a.name, a.color, a.sortOrder, a.userId])).toEqual(
      ['slate', 'blue', 'violet', 'teal'].map((color, i) => [names[i], color, i, user.id]),
    );
    const found = await server.database.db.select().from(projects);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: inbox, isInbox: true, kind: 'project', status: 'active', areaId: rows[0]?.id, userId: user.id });
  });

  it('is Arabic unless another language is asked for', async () => {
    await start();
    const { locale: _, ...withoutLocale } = ACCOUNT;
    expect((await server.client.ok('register', { body: withoutLocale })).locale).toBe('ar');
  });

  it('is refused with values that are not valid, leaving nothing behind', async () => {
    await start();
    const response = await server.client.raw('register', { body: { ...ACCOUNT, password: 'too short', timeZone: 'Mars/Base' } });
    expect(response.status).toBe(400);
    expect(Object.keys((await response.json()).error.fields).sort()).toEqual(['password', 'timeZone']);
    expect(await server.client.ok('authStatus')).toMatchObject({ registrationOpen: true });
  });
});

describe('the setup code', () => {
  it('is needed when there is one', async () => {
    await start({ setupCode: SETUP_CODE });
    expect(await server.client.ok('authStatus')).toEqual({ registrationOpen: true, setupCodeRequired: true });
    for (const setupCode of [undefined, '', 'open sesame pleasE', `${SETUP_CODE} `]) {
      expect(await server.client.fail('register', { body: { ...ACCOUNT, setupCode } })).toBe('SETUP_CODE_INVALID');
    }
    expect(hashPassword).not.toHaveBeenCalled();
    expect(await server.database.db.select().from(users)).toHaveLength(0);
    await server.client.ok('register', { body: { ...ACCOUNT, setupCode: SETUP_CODE } });
  });

  it('cannot be guessed more than 10 times in 15 minutes from one network', async () => {
    await start({ setupCode: SETUP_CODE });
    const { client } = server;
    for (let i = 1; i <= 10; i++) {
      client.headers = { 'x-forwarded-for': `2001:db8:0:5::${i}` };
      expect(await client.fail('register', { body: { ...ACCOUNT, setupCode: 'guess' } })).toBe('SETUP_CODE_INVALID');
    }
    client.headers = { 'x-forwarded-for': '2001:db8:0:5:ffff::1' };
    expect(await client.fail('register', { body: { ...ACCOUNT, setupCode: SETUP_CODE } })).toBe('RATE_LIMITED');
    client.headers = { 'x-forwarded-for': '2001:db8:0:6::1' };
    expect(await client.fail('register', { body: { ...ACCOUNT, setupCode: 'guess' } })).toBe('SETUP_CODE_INVALID');
    later(15 * MINUTE);
    client.headers = { 'x-forwarded-for': '2001:db8:0:5::1' };
    await client.ok('register', { body: { ...ACCOUNT, setupCode: SETUP_CODE } });
  });
});

describe('signing in', () => {
  it('answers a wrong password and an unknown email the same way, after the same work', async () => {
    await startWithAccount();
    const wrong = await server.newClient().raw('login', { body: WRONG });
    const unknown = await server.newClient().raw('login', { body: { ...WRONG, email: 'nobody@example.test' } });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    const text = await wrong.text();
    expect(JSON.parse(text).error.code).toBe('INVALID_CREDENTIALS');
    expect(await unknown.text()).toBe(text);
    expect(verifyPassword).toHaveBeenCalledTimes(2);
    expect([...wrong.headers.getSetCookie(), ...unknown.headers.getSetCookie()]).toEqual([]);
  });

  it('stops after 10 attempts without hashing, also with the right password, until the window is over', async () => {
    await startWithAccount();
    const client = server.newClient();
    for (let i = 0; i < 10; i++) expect(await client.fail('login', { body: WRONG })).toBe('INVALID_CREDENTIALS');
    const refused = await client.raw('login', { body: CREDENTIALS });
    expect(refused.status).toBe(429);
    expect((await refused.json()).error.code).toBe('RATE_LIMITED');
    expect(verifyPassword).toHaveBeenCalledTimes(10);

    const elsewhere = server.newClient();
    elsewhere.headers = { 'x-forwarded-for': '203.0.113.7' };
    await elsewhere.ok('login', { body: CREDENTIALS });

    later(15 * MINUTE - 1);
    expect(await client.fail('login', { body: CREDENTIALS })).toBe('RATE_LIMITED');
    later(1);
    await client.ok('login', { body: CREDENTIALS });
  });

  it('counts attempts sent at the same moment', async () => {
    await startWithAccount();
    const responses = await Promise.all(Array.from({ length: 14 }, () => server.newClient().raw('login', { body: WRONG })));
    expect(statuses(responses)).toEqual([...Array(10).fill(401), ...Array(4).fill(429)]);
    expect(verifyPassword).toHaveBeenCalledTimes(10);
  });

  it('starts counting again after a success', async () => {
    await startWithAccount();
    const client = server.newClient();
    for (let round = 0; round < 2; round++) {
      const wrong = await Promise.all(Array.from({ length: 9 }, () => client.raw('login', { body: WRONG })));
      expect(statuses(wrong)).toEqual(Array(9).fill(401));
      await client.ok('login', { body: CREDENTIALS });
    }
    expect(await server.database.db.select().from(authAttempts)).toEqual([]);
  });

  it('forgets windows older than a day', async () => {
    await startWithAccount();
    const client = server.newClient();
    await client.fail('login', { body: WRONG });
    client.headers = { 'x-forwarded-for': '203.0.113.7' };
    later(DAY);
    await client.fail('login', { body: WRONG });
    expect(await server.database.db.select().from(authAttempts)).toHaveLength(2);
    later(1);
    await client.fail('login', { body: WRONG });
    expect((await server.database.db.select().from(authAttempts)).map((a) => a.key)).toEqual(['login:203.0.113.7']);
  });
});

describe('cookies', () => {
  const attributes = (line: string) => line.split('; ').slice(1).filter((a) => !/^(expires|max-age)=/i.test(a)).sort();
  const lifetime = (line: string) => Date.parse(/expires=([^;]+)/i.exec(line)?.[1] ?? '') - Date.now();

  it.each([
    ['development', { production: false }, []],
    ['production', { production: true, setupCode: SETUP_CODE }, ['Secure']],
  ])('are closed to scripts and to other sites (%s), and cleared the way they were set', async (_, config, secure) => {
    await start(config);
    const { client } = server;
    const expected = {
      lm_access: ['HttpOnly', 'Path=/api', 'SameSite=Strict', ...secure].sort(),
      lm_refresh: ['HttpOnly', 'Path=/api/auth', 'SameSite=Strict', ...secure].sort(),
    };
    const inspect = async (response: Response) => {
      expect(response.ok).toBe(true);
      const lines = response.headers.getSetCookie();
      expect(Object.fromEntries(lines.map((line) => [line.split('=')[0], attributes(line)]))).toEqual(expected);
      return Object.fromEntries(lines.map((line) => [line.split('=')[0], lifetime(line)]));
    };
    const lifetimes = { lm_access: 15 * MINUTE, lm_refresh: 60 * DAY };
    expect(await inspect(await client.raw('register', { body: { ...ACCOUNT, setupCode: SETUP_CODE } }))).toEqual(lifetimes);
    expect(await inspect(await client.raw('refresh'))).toEqual(lifetimes);
    expect(await inspect(await client.raw('login', { body: CREDENTIALS }))).toEqual(lifetimes);
    for (const left of Object.values(await inspect(await client.raw('logout')))) expect(left).toBeLessThan(0);
    expect(client.cookies.size).toBe(0);
  });
});

describe('refresh', () => {
  it('trades the cookie for a new one each time', async () => {
    await startWithAccount();
    const seen = new Set([refreshCookie(server.client)]);
    for (let i = 0; i < 3; i++) {
      later(2 * MINUTE);
      expect(await server.client.ok('refresh')).toMatchObject({ email: ACCOUNT.email });
      seen.add(refreshCookie(server.client));
    }
    expect(seen.size).toBe(4);
    expect(new Set([...seen].map((value) => value.split('.')[0])).size).toBe(1);
  });

  it('gives a new access token after the old one expired', async () => {
    await startWithAccount();
    later(15 * MINUTE - SECOND);
    await server.client.ok('me');
    later(SECOND);
    expect(await server.client.fail('me')).toBe('UNAUTHENTICATED');
    await server.client.ok('refresh');
    await server.client.ok('me');
  });

  it('accepts the previous token for 60 seconds and changes nothing', async () => {
    await startWithAccount();
    const { client, database } = server;
    const lostAnswer = copyOf(client);
    await client.ok('refresh');
    const stored = await database.db.select().from(authSessions);
    later(60 * SECOND);
    const again = copyOf(lostAnswer);
    await again.ok('refresh');
    expect(refreshCookie(again)).toBe(refreshCookie(client));
    expect(await database.db.select().from(authSessions)).toEqual(stored);
    await again.ok('me');
    await again.ok('refresh');
  });

  it('ends the session when the previous token comes after 60 seconds', async () => {
    await startWithAccount();
    const { client, database } = server;
    const thief = copyOf(client);
    await client.ok('refresh');
    later(60 * SECOND + 1);
    expect(await thief.fail('refresh')).toBe('UNAUTHENTICATED');
    expect(await database.db.select().from(authSessions)).toEqual([]);
    expect(await client.fail('me')).toBe('UNAUTHENTICATED');
    expect(await client.fail('refresh')).toBe('UNAUTHENTICATED');
  });

  it('ends the session for a token from before the previous one, even at once', async () => {
    await startWithAccount();
    const { client } = server;
    const device = await otherDevice();
    const thief = copyOf(client);
    await client.ok('refresh');
    await client.ok('refresh');
    expect(await thief.fail('refresh')).toBe('UNAUTHENTICATED');
    expect(await client.fail('me')).toBe('UNAUTHENTICATED');
    expect(await client.fail('refresh')).toBe('UNAUTHENTICATED');
    await device.ok('refresh');
  });

  it('works for two tabs at the same moment', async () => {
    await startWithAccount();
    const tabs = [copyOf(server.client), copyOf(server.client)] as const;
    await Promise.all(tabs.map((tab) => tab.ok('refresh')));
    expect(refreshCookie(tabs[0])).toBe(refreshCookie(tabs[1]));
    expect(refreshCookie(tabs[0])).not.toBe(refreshCookie(server.client));
    for (const tab of tabs) await tab.ok('me');
    await tabs[0].ok('refresh');
  });

  it('keeps a session alive for 60 days from its last use', async () => {
    await startWithAccount();
    later(59 * DAY);
    await server.client.ok('refresh');
    later(59 * DAY);
    await server.client.ok('refresh');
    later(60 * DAY);
    expect(await server.client.fail('refresh')).toBe('UNAUTHENTICATED');
  });

  it('refuses what is not a refresh cookie, without touching the session', async () => {
    await startWithAccount();
    const { client } = server;
    const stranger = server.newClient();
    expect(await stranger.fail('refresh')).toBe('UNAUTHENTICATED');
    // cookie-parser reads the last one as JSON.
    for (const value of ['', '.', 'nonsense', '00000000-0000-4000-8000-000000000000.secret', 'j:{"a":1}']) {
      stranger.cookies.set('lm_refresh', encodeURIComponent(value));
      expect(await stranger.fail('refresh'), value).toBe('UNAUTHENTICATED');
    }
    await client.ok('refresh');
  });
});

describe('the access token', () => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  function forge(claims: object, { alg = 'HS256', secret = JWT_SECRET }: { alg?: string; secret?: string } = {}): string {
    const body = `${encode({ alg, typ: 'JWT' })}.${encode(claims)}`;
    if (alg === 'none') return `${body}.`;
    return `${body}.${createHmac(alg.replace('HS', 'sha'), secret).update(body).digest('base64url')}`;
  }

  it('is refused unless this server signed it, with HS256, for a living session of that user', async () => {
    await startWithAccount();
    const user = await server.client.ok('me');
    const sid = refreshCookie(server.client).split('.')[0];
    const now = Date.now() / SECOND;
    const claims = { sub: user.id, sid, iat: now, exp: now + 60 };
    const tryToken = async (token: string) => {
      const client = server.newClient();
      client.cookies.set('lm_access', token);
      return (await client.raw('me')).status;
    };
    // Shows that the tokens below fail for what is wrong with them, not for how the test makes them.
    expect(await tryToken(forge(claims))).toBe(200);
    const id = '00000000-0000-4000-8000-000000000000';
    const refused = {
      'alg none': forge(claims, { alg: 'none' }),
      'another secret': forge(claims, { secret: 'another-secret-another-secret-another-1' }),
      'another algorithm': forge(claims, { alg: 'HS512' }),
      expired: forge({ ...claims, exp: now }),
      'another user': forge({ ...claims, sub: id }),
      'another session': forge({ ...claims, sid: id }),
      'no session': forge({ ...claims, sid: undefined }),
      'claims changed after signing': [forge(claims).split('.')[0], encode({ ...claims, exp: now + 9999 }), forge(claims).split('.')[2]].join('.'),
      nonsense: 'nonsense',
      empty: '',
    };
    for (const [name, token] of Object.entries(refused)) expect(await tryToken(token), name).toBe(401);
  });

  it('stops working when its session has run out', async () => {
    await startWithAccount();
    await server.database.db.update(authSessions).set({ expiresAt: new Date(Date.now()) });
    expect(await server.client.fail('me')).toBe('UNAUTHENTICATED');
  });

  it('is needed on every route that is not public', async () => {
    await startWithAccount();
    const params = { id: '00000000-0000-4000-8000-000000000000', date: '2027-01-05', year: '2027' };
    const closed = (Object.keys(routes) as (keyof typeof routes)[]).filter((name) => !(routes[name] as RouteDef).public);
    const answers = await Promise.all(closed.map(async (name) => [name, (await server.newClient().raw(name, { params })).status] as const));
    expect(answers.filter(([, status]) => status !== 401)).toEqual([]);
  });
});

describe('signing out', () => {
  it('ends this session only, for every copy of its cookies', async () => {
    await startWithAccount();
    const { client } = server;
    const device = await otherDevice();
    const copy = copyOf(client);
    await client.ok('logout');
    expect(client.cookies.size).toBe(0);
    expect(await copy.fail('me')).toBe('UNAUTHENTICATED');
    expect(await copy.fail('refresh')).toBe('UNAUTHENTICATED');
    await device.ok('me');
    await device.ok('refresh');
  });

  it('works after the access token expired', async () => {
    await startWithAccount();
    later(16 * MINUTE);
    const copy = copyOf(server.client);
    await server.client.ok('logout');
    expect(await copy.fail('refresh')).toBe('UNAUTHENTICATED');
    expect(await server.database.db.select().from(authSessions)).toEqual([]);
  });

  it('works with the access cookie alone', async () => {
    await startWithAccount();
    server.client.cookies.delete('lm_refresh');
    await server.client.ok('logout');
    expect(await server.database.db.select().from(authSessions)).toEqual([]);
  });

  it('clears the cookies of someone who is not signed in', async () => {
    await startWithAccount();
    const response = await server.newClient().raw('logout');
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toHaveLength(2);
    await server.client.ok('me');
  });
});

describe('changing the password', () => {
  const NEW_PASSWORD = 'a different long one';
  const change = { currentPassword: ACCOUNT.password, newPassword: NEW_PASSWORD };

  it('ends every other session at once and keeps this one', async () => {
    await startWithAccount();
    const { client } = server;
    const device = await otherDevice();
    await client.ok('changePassword', { body: change });
    expect(await device.fail('me')).toBe('UNAUTHENTICATED');
    expect(await device.fail('refresh')).toBe('UNAUTHENTICATED');
    await client.ok('me');
    await client.ok('refresh');
    expect(await device.fail('login', { body: CREDENTIALS })).toBe('INVALID_CREDENTIALS');
    await device.ok('login', { body: { ...CREDENTIALS, password: NEW_PASSWORD } });
  });

  it('needs the current password and a new one that is long enough', async () => {
    await startWithAccount();
    const { client } = server;
    const device = await otherDevice();
    expect(await client.fail('changePassword', { body: { ...change, currentPassword: 'wrong horse' } })).toBe('WRONG_PASSWORD');
    const short = await client.raw('changePassword', { body: { ...change, newPassword: 'short' } });
    expect((await short.json()).error).toMatchObject({ code: 'VALIDATION', fields: { newPassword: expect.any(String) } });
    await device.ok('me');
    await device.ok('login', { body: CREDENTIALS });
  });

  it('allows 10 attempts, counted apart from signing in', async () => {
    await startWithAccount();
    const { client } = server;
    const wrong = { ...change, currentPassword: 'wrong horse' };
    const responses = await Promise.all(Array.from({ length: 10 }, () => client.raw('changePassword', { body: wrong })));
    expect(statuses(responses)).toEqual(Array(10).fill(403));
    expect(await client.fail('changePassword', { body: change })).toBe('RATE_LIMITED');
    await otherDevice();
    later(15 * MINUTE);
    await client.ok('refresh');
    await client.ok('changePassword', { body: change });
  });

  it('lets only one of two changes from the same password through', async () => {
    await startWithAccount();
    const { client } = server;
    const device = await otherDevice();
    const responses = await Promise.all([client, device].map((c) => c.raw('changePassword', { body: change })));
    expect(statuses(responses)).toEqual([204, 403]);
    expect(await server.database.db.select().from(authSessions)).toHaveLength(1);
  });

  it('does not let in a sign-in with the old password that was being checked meanwhile', async () => {
    await startWithAccount();
    const { client, database } = server;
    let release = () => {};
    const passwordChanged = new Promise<void>((resolve) => { release = resolve; });
    vi.mocked(verifyPassword).mockImplementationOnce(async () => { await passwordChanged; return true; });
    const slow = server.newClient();
    const signIn = slow.fail('login', { body: CREDENTIALS });
    await vi.waitFor(() => expect(verifyPassword).toHaveBeenCalledTimes(1));
    await client.ok('changePassword', { body: change });
    release();
    expect(await signIn).toBe('INVALID_CREDENTIALS');
    expect(await database.db.select().from(authSessions)).toHaveLength(1);
  });
});

describe('changing my details', () => {
  it('changes only what was sent, and is seen by the next request', async () => {
    await startWithAccount();
    const { client } = server;
    const before = await client.ok('me');
    const changed = await client.ok('updateMe', { body: { displayName: ' عمر ', timeZone: 'Asia/Riyadh', weekStart: 0 } });
    expect(changed).toEqual({ ...before, displayName: 'عمر', timeZone: 'Asia/Riyadh', weekStart: 0 });
    expect(await client.ok('updateMe', { body: { locale: 'ar' } })).toEqual({ ...changed, locale: 'ar' });
    expect(await client.ok('updateMe', { body: {} })).toEqual({ ...changed, locale: 'ar' });
    expect(await client.ok('me')).toEqual({ ...changed, locale: 'ar' });
  });

  it('ignores fields that are not meant to be changed here', async () => {
    await startWithAccount();
    const before = await server.client.ok('me');
    const response = await server.client.raw('updateMe', { body: { email: 'new@example.test', id: 'x', passwordHash: 'x' } });
    expect(await response.json()).toEqual(before);
    await otherDevice();
  });

  it('refuses values that do not exist', async () => {
    await startWithAccount();
    for (const body of [{ timeZone: 'Mars/Base' }, { weekStart: 7 }, { locale: 'fr' }, { displayName: '  ' }]) {
      expect(await server.client.fail('updateMe', { body })).toBe('VALIDATION');
    }
  });
});

describe('requests from another site', () => {
  const from = (origin: string, more: Record<string, string> = {}) => {
    const client = copyOf(server.client);
    client.headers = { origin, ...more };
    return client;
  };

  it('cannot change anything, whether signed in or not', async () => {
    await startWithAccount();
    const host = new URL(server.url).host;
    for (const origin of ['https://evil.example', 'null', 'nonsense', `http://${host}.evil.example`, 'http://127.0.0.1:1']) {
      expect(await from(origin).fail('updateMe', { body: { displayName: 'x' } }), origin).toBe('FORBIDDEN_ORIGIN');
      expect(await from(origin).fail('login', { body: CREDENTIALS }), origin).toBe('FORBIDDEN_ORIGIN');
    }
    const stranger = server.newClient();
    stranger.headers = { origin: 'https://evil.example' };
    expect(await stranger.fail('updateMe', { body: {} })).toBe('FORBIDDEN_ORIGIN');
    expect(await from('https://evil.example').fail('logout')).toBe('FORBIDDEN_ORIGIN');
    expect((await server.client.ok('me')).displayName).toBe('Me');
  });

  it('may still read, which the browser hides from them', async () => {
    await startWithAccount();
    await from('https://evil.example').ok('authStatus');
  });

  it('are told apart by the public host behind a proxy', async () => {
    await startWithAccount();
    const proxied = { 'x-forwarded-host': 'plan.example' };
    await from('https://plan.example', proxied).ok('updateMe', { body: {} });
    expect(await from('https://evil.example', proxied).fail('updateMe', { body: {} })).toBe('FORBIDDEN_ORIGIN');
    // The Vite dev server passes the browser's host on, port included.
    await from('http://localhost:5173', { 'x-forwarded-host': 'localhost:5173' }).ok('updateMe', { body: {} });
    expect(await from('http://localhost:3000', { 'x-forwarded-host': 'localhost:5173' }).fail('updateMe', { body: {} })).toBe('FORBIDDEN_ORIGIN');
  });

  it('are let through from the same address or an allowed one', async () => {
    await startWithAccount({ allowedOrigins: ['https://plan.example'] });
    await from(server.url).ok('updateMe', { body: {} });
    await from('https://plan.example').ok('updateMe', { body: {} });
    expect(await from('http://plan.example').fail('updateMe', { body: {} })).toBe('FORBIDDEN_ORIGIN');
  });
});

it('never sends a password, hash or token in an answer, and stores no token', async () => {
  await start();
  const { client, database } = server;
  const bodies: string[] = [];
  const tokens: string[] = [];
  const call = async (...args: Parameters<TestClient['raw']>) => {
    const response = await client.raw(...args);
    bodies.push(await response.text());
    tokens.push(...[...client.cookies.values()].flatMap((value) => [value, ...value.split('.').slice(1)]));
    return response.status;
  };
  expect(await call('register', { body: ACCOUNT })).toBe(201);
  expect(await call('refresh')).toBe(200);
  expect(await call('login', { body: CREDENTIALS })).toBe(200);
  expect(await call('me')).toBe(200);
  expect(await call('updateMe', { body: { displayName: 'Me again' } })).toBe(200);
  for (const body of bodies) expect(Object.keys(JSON.parse(body)).sort()).toEqual(Object.keys(zUser.shape).sort());
  expect(await call('register', { body: ACCOUNT })).toBe(403);
  expect(await call('login', { body: WRONG })).toBe(401);
  expect(await call('changePassword', { body: { currentPassword: 'wrong horse', newPassword: 'another long one' } })).toBe(403);

  const [user] = await database.db.select().from(users);
  const sessions = await database.db.select().from(authSessions);
  const secrets = [ACCOUNT.password, WRONG.password, user?.passwordHash ?? '', ...sessions.map((s) => s.tokenHash), ...tokens];
  expect(secrets.every((secret) => secret.length > 5)).toBe(true);
  for (const secret of secrets) expect(bodies.join('\n')).not.toContain(secret);
  const stored = JSON.stringify([user, sessions]);
  for (const token of tokens) expect(stored).not.toContain(token);
  expect(stored).not.toContain(ACCOUNT.password);
});
