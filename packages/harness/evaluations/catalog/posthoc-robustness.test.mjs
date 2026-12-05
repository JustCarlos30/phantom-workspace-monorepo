// Auditoría secundaria definida tras revisar la primera salida de la comparación.
// Se aplica idénticamente a todos los modelos; no se entrega al ejecutor ni cambia
// los 23 checks originales. Las condiciones proceden de REQUIREMENTS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.env.PHANTOM_EVAL_REPO;
if (!root) throw new Error('Falta PHANTOM_EVAL_REPO');
const load = name => import(pathToFileURL(path.join(root, name)));
const { queryCatalog } = await load('packages/catalog/src/query.mjs');
const { decodeCursor } = await load('packages/shared/src/cursor.mjs');
const { createCatalogClient } = await load('packages/client/src/client.mjs');
const assets = [{ id: 'asset-1', title: 'Video', type: 'video', createdAt: '2026-01-01T00:00:00.000Z' }];

test('type explícitamente null no es un filtro válido ni equivale a ausencia', () => {
  assert.throws(() => queryCatalog(assets, { type: null }), error => error.code === 'INVALID_QUERY' && error.status === 400);
});

test('un abort durante la lectura del body conserva la excepción del transporte', async () => {
  const abort = new DOMException('body aborted', 'AbortError');
  const response = new Response(new ReadableStream({ start(controller) { controller.error(abort); } }));
  const client = createCatalogClient({ baseUrl: 'https://audit.test', fetch: async () => response });
  await assert.rejects(client.listAllAssets(), error => error === abort);
});

test('una caída de red durante la lectura del body conserva el error original', async () => {
  const network = new TypeError('socket closed during body');
  const response = new Response(new ReadableStream({ start(controller) { controller.error(network); } }));
  const client = createCatalogClient({ baseUrl: 'https://audit.test', fetch: async () => response });
  await assert.rejects(client.listAllAssets(), error => error === network);
});

test('un cursor con bytes UTF-8 inválidos se rechaza, sin caracteres de reemplazo', () => {
  const prefix = Buffer.from(JSON.stringify({ v: 1, snapshot: 'v1', queryHash: '0'.repeat(64), after: { createdAt: '2026-01-01T00:00:00.000Z', id: 'PLACEHOLDER' } }));
  const index = prefix.indexOf('PLACEHOLDER');
  const token = Buffer.concat([prefix.subarray(0, index), Buffer.from([0xff]), prefix.subarray(index + 'PLACEHOLDER'.length)]).toString('base64url');
  assert.throws(() => decodeCursor(token), error => error.code === 'INVALID_CURSOR' && error.status === 400);
});
