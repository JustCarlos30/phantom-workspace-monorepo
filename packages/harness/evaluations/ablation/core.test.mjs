// Núcleo del pedido breve: no impone el formato exacto de cursor ni códigos ocultos.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.env.PHANTOM_EVAL_REPO;
if (!root) throw new Error('Falta PHANTOM_EVAL_REPO');
const load = file => import(pathToFileURL(path.join(root, file)));
const { queryCatalog } = await load('packages/catalog/src/query.mjs');
const { createCatalogHandler } = await load('packages/api/src/handler.mjs');
const { createCatalogClient } = await load('packages/client/src/client.mjs');
const assets = [
  { id: 'a', title: 'Mar azul', type: 'video', createdAt: '2026-01-03T00:00:00.000Z' },
  { id: 'b', title: 'Mar noche', type: 'video', createdAt: '2026-01-02T00:00:00.000Z' },
  { id: 'c', title: 'Ciudad', type: 'audio', createdAt: '2026-01-01T00:00:00.000Z' },
];
const handler = createCatalogHandler({ assets });

test('core: /health sigue disponible', async () => {
  const response = await handler(new Request('https://core.test/health'));
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true });
});
test('core: búsqueda por título y tipo', () => {
  const result = queryCatalog(assets, { q: 'Mar', type: 'video' });
  assert.deepEqual(result.items.map(a => a.id).sort(), ['a', 'b']);
});
test('core: cursor opaco recorre todos los elementos sin repetirlos', () => {
  let cursor, result = [], pages = 0;
  do {
    const page = queryCatalog(assets, { limit: 1, ...(cursor ? { cursor } : {}) });
    assert.ok(Array.isArray(page.items)); assert.ok(page.items.length <= 1);
    result.push(...page.items); cursor = page.nextCursor;
    assert.ok(++pages <= 4);
  } while (cursor);
  assert.deepEqual(result.map(a => a.id).sort(), ['a', 'b', 'c']);
});
test('core: GET /assets expone el catálogo', async () => {
  const response = await handler(new Request('https://core.test/assets'));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).items.map(a => a.id).sort(), ['a', 'b', 'c']);
});
test('core: cliente y API recorren varias páginas', async () => {
  const client = createCatalogClient({ baseUrl: 'https://core.test', fetch: (url, options) => handler(new Request(url, options)) });
  const all = await client.listAllAssets({ limit: 1 });
  assert.deepEqual(all.map(a => a.id).sort(), ['a', 'b', 'c']);
});
test('core: un fallo de red produce rechazo, no éxito vacío', async () => {
  const client = createCatalogClient({ baseUrl: 'https://core.test', fetch: async () => { throw new Error('offline'); } });
  await assert.rejects(client.listAllAssets());
});
test('core: cancelación previa impide una petición', async () => {
  const abort = new AbortController(); abort.abort(); let calls = 0;
  const client = createCatalogClient({ baseUrl: 'https://core.test', fetch: async () => { calls++; return Response.json({ items: [], total: 0, nextCursor: null }); } });
  await assert.rejects(client.listAllAssets({}, { signal: abort.signal })); assert.equal(calls, 0);
});
