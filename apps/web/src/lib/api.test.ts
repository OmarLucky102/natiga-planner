import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';

afterEach(() => { vi.unstubAllGlobals(); });

const id = '00000000-0000-4000-9000-000000000001';
const note = (length: number) => api('updateTask', { params: { id }, body: { note: 'م'.repeat(length) } });

/** Requests that stay open until `answer` is called. */
function holdRequests() {
  const waiting: { init: RequestInit; answer: () => void; fail: () => void }[] = [];
  vi.stubGlobal('fetch', (_address: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    waiting.push({ init, answer: () => resolve(Response.json({})), fail: () => reject(new TypeError('Failed to fetch')) });
  }));
  return { waiting, kept: () => waiting.map(({ init }) => init.keepalive ?? false) };
}

it('lets a change outlive the page, but not a read', async () => {
  const { waiting, kept } = holdRequests();
  const all = [note(5000), api('listAreas')];
  expect(kept()).toEqual([true, false]);
  for (const request of waiting) request.answer();
  await Promise.all(all);
});

it('sends a change the normal way while there is no room for it, counted in bytes', async () => {
  const { waiting, kept } = holdRequests();
  // About 10 KB each: the letters take two bytes.
  const all = [1, 2, 3, 4, 5].map(() => note(5000));
  expect(kept()).toEqual([true, true, true, true, false]);
  waiting[0]?.fail();
  await expect(all[0]).rejects.toMatchObject({ code: 'OFFLINE' });
  all.push(note(5000), note(30_000));
  expect(kept().slice(5)).toEqual([true, false]);
  for (const request of waiting) request.answer();
  await Promise.all(all.slice(1));
});
