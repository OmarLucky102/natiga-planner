import { afterAll, beforeAll, expect, it } from 'vitest';
import { startServer, type TestServer } from './harness.js';

let server: TestServer;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());

it('answers when the database does', async () => {
  expect(await server.client.ok('health')).toEqual({ ok: true });
});

it('reports unknown addresses in the API error format', async () => {
  const response = await fetch(`${server.url}/api/nothing-here`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});
