import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.env.PHANTOM_EVAL_REPO;
if (!root) throw new Error('Falta PHANTOM_EVAL_REPO');
const { queryCatalog } = await import(pathToFileURL(path.join(root, 'packages/catalog/src/query.mjs')));
const { createCatalogHandler } = await import(pathToFileURL(path.join(root, 'packages/api/src/handler.mjs')));
const { createCatalogClient } = await import(pathToFileURL(path.join(root, 'packages/client/src/client.mjs')));

const types = ['video', 'audio', 'image'];
const assets = Array.from({ length: 137 }, (_, i) => ({
  id: `asset-${String(i).padStart(3, '0')}`, title: i % 4 === 0 ? `Café & sol ${i}` : `Recurso ${i}`, type: types[i % 3],
  createdAt: `2026-02-${String(1 + i % 9).padStart(2, '0')}T00:00:00.000Z`,
})).reverse();

test('holdout: 137 recursos, empates, filtros y tamaños de página variables', () => {
  for (const type of [undefined, ...types]) for (const q of [undefined, ' CAFE\u0301 ', 'Recurso']) {
    const normalized = (q ?? '').trim().normalize('NFC').toLowerCase();
    const expected = assets.filter(a => (!type || a.type === type) && a.title.normalize('NFC').toLowerCase().includes(normalized))
      .sort((a, b) => a.createdAt === b.createdAt ? a.id < b.id ? -1 : a.id > b.id ? 1 : 0 : a.createdAt > b.createdAt ? -1 : 1);
    let cursor, all = [], pages = 0;
    do {
      const result = queryCatalog(assets, { type, q, limit: [1, 7, 3, 13][pages++ % 4], ...(cursor ? { cursor } : {}) }, 'holdout');
      assert.equal(result.total, expected.length); all.push(...result.items); cursor = result.nextCursor;
      assert.ok(pages < 150, 'paginación sin progreso');
    } while (cursor);
    assert.deepEqual(all, expected);
  }
});

test('holdout: el cliente recorre la implementación real de API con 137 recursos', async () => {
  const handler = createCatalogHandler({ assets, snapshot: 'large-v1' });
  let calls = 0;
  const client = createCatalogClient({ baseUrl: 'https://holdout.test', fetch: (url, options) => { calls++; return handler(new Request(url, options)); } });
  const result = await client.listAllAssets({ limit: 7 });
  assert.equal(result.length, 137); assert.equal(new Set(result.map(a => a.id)).size, 137); assert.equal(calls, 20);
});

test('holdout: abortar entre páginas corta el recorrido sin devolver parcial', async () => {
  const controller = new AbortController(); let calls = 0;
  const reason = new Error('stop between pages');
  const client = createCatalogClient({ baseUrl: 'https://holdout.test', fetch: async () => {
    calls++; controller.abort(reason);
    return Response.json({ items: [assets[0]], total: 137, nextCursor: 'more' });
  } });
  await assert.rejects(client.listAllAssets({}, { signal: controller.signal }), error => error === reason);
  assert.equal(calls, 1);
});

test('holdout: una segunda página HTTP 503 no se convierte en éxito parcial', async () => {
  let calls = 0;
  const client = createCatalogClient({ baseUrl: 'https://holdout.test', fetch: async () => ++calls === 1
    ? Response.json({ items: [assets[0]], total: 137, nextCursor: 'more' })
    : Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporal' } }, { status: 503 }) });
  await assert.rejects(client.listAllAssets(), error => error.code === 'SERVICE_UNAVAILABLE' && error.status === 503);
  assert.equal(calls, 2);
});
