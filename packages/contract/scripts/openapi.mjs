// Writes docs/openapi.json from the route table. Run: npm run openapi
import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { routes, zApiError } from '../dist/index.js';

const schema = (s, io) => {
  const { $schema, ...rest } = z.toJSONSchema(s, { io, unrepresentable: 'any' });
  return rest;
};
const parameters = (s, where) => {
  const { properties = {}, required = [] } = schema(s, 'input');
  return Object.entries(properties).map(([name, value]) => ({
    name, in: where, required: where === 'path' || required.includes(name), schema: value,
  }));
};
const json = (s) => ({ content: { 'application/json': { schema: s } } });

const paths = {};
for (const [operationId, r] of Object.entries(routes)) {
  const path = `/api${r.path.replace(/:(\w+)/g, '{$1}')}`;
  paths[path] ??= {};
  paths[path][r.method.toLowerCase()] = {
    operationId,
    summary: r.summary,
    ...(r.public ? { security: [] } : {}),
    parameters: [...(r.params ? parameters(r.params, 'path') : []), ...(r.query ? parameters(r.query, 'query') : [])],
    ...(r.body ? { requestBody: { required: true, ...json(schema(r.body, 'input')) } } : {}),
    responses: {
      [r.status]: { description: r.summary, ...(r.response ? json(schema(r.response, 'output')) : {}) },
      default: { description: 'Error', ...json({ $ref: '#/components/schemas/ApiError' }) },
    },
  };
}

const out = new URL('../../../docs/openapi.json', import.meta.url);
await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, `${JSON.stringify({
  openapi: '3.1.0',
  info: { title: 'Life Manager API', version: '0.1.0' },
  security: [{ accessCookie: [] }],
  paths,
  components: {
    securitySchemes: { accessCookie: { type: 'apiKey', in: 'cookie', name: 'lm_access' } },
    schemas: { ApiError: schema(zApiError, 'output') },
  },
}, null, 2)}\n`);
console.log(`docs/openapi.json: ${Object.keys(routes).length} operations`);
