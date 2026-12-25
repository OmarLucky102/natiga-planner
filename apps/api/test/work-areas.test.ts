import { afterEach, beforeEach, expect, it } from 'vitest';
import { startSignedIn, type TestServer } from './harness.js';

let server: TestServer;
beforeEach(async () => { server = await startSignedIn(); });
afterEach(() => server.close());

const names = async () => (await server.client.ok('listAreas')).map((area) => area.name);
const areaNamed = async (name: string) => {
  const area = (await server.client.ok('listAreas')).find((a) => a.name === name);
  if (!area) throw new Error(`No area ${name}`);
  return area;
};

it('lists areas in display order and counts the inbox', async () => {
  const areas = await server.client.ok('listAreas');
  expect(areas.map((a) => [a.name, a.sortOrder, a.projectCount])).toEqual([['Personal', 0, 1], ['Work', 1, 0], ['Learning', 2, 0], ['Health', 3, 0]]);
});

it('adds an area at the end, and keeps the order that is given', async () => {
  const { client } = server;
  const home = await client.ok('createArea', { body: { name: '  Home ', color: 'amber' } });
  expect(home).toMatchObject({ name: 'Home', color: 'amber', sortOrder: 4, projectCount: 0 });
  // The same place as Personal: the name decides.
  await client.ok('updateArea', { params: { id: home.id }, body: { sortOrder: 0 } });
  expect(await names()).toEqual(['Home', 'Personal', 'Work', 'Learning', 'Health']);
  await client.ok('updateArea', { params: { id: home.id }, body: { sortOrder: 2 } });
  expect(await names()).toEqual(['Personal', 'Work', 'Home', 'Learning', 'Health']);
});

it('changes only what is sent', async () => {
  const work = await areaNamed('Work');
  const changed = await server.client.ok('updateArea', { params: { id: work.id }, body: { color: 'pink' } });
  expect(changed).toEqual({ ...work, color: 'pink' });
});

it('refuses a name that is taken, on adding and on renaming', async () => {
  const { client } = server;
  const work = await areaNamed('Work');
  expect(await client.fail('createArea', { body: { name: 'Health', color: 'pink' } })).toBe('AREA_NAME_TAKEN');
  expect(await client.fail('updateArea', { params: { id: work.id }, body: { name: 'Health' } })).toBe('AREA_NAME_TAKEN');
  await client.ok('updateArea', { params: { id: work.id }, body: { name: 'Work' } });
  expect(await names()).toEqual(['Personal', 'Work', 'Learning', 'Health']);
});

it('deletes an area only once its projects are gone', async () => {
  const { client } = server;
  const work = await areaNamed('Work');
  const project = await client.ok('createProject', { body: { name: 'Site', kind: 'project', areaId: work.id } });
  expect((await areaNamed('Work')).projectCount).toBe(1);
  expect(await client.fail('deleteArea', { params: { id: work.id } })).toBe('AREA_NOT_EMPTY');
  expect(await client.fail('deleteArea', { params: { id: (await areaNamed('Personal')).id } })).toBe('AREA_NOT_EMPTY');
  await client.ok('deleteProject', { params: { id: project.id } });
  await client.ok('deleteArea', { params: { id: work.id } });
  expect(await names()).toEqual(['Personal', 'Learning', 'Health']);
  expect(await client.fail('deleteArea', { params: { id: work.id } })).toBe('NOT_FOUND');
});
