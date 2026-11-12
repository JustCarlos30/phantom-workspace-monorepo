import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { queryCatalog } from '../packages/catalog/src/query.mjs';
import { encodeCursor, decodeCursor } from '../packages/shared/src/cursor.mjs';
import { createCatalogHandler } from '../packages/api/src/handler.mjs';
import { createCatalogClient } from '../packages/client/src/client.mjs';
import { assets, errorCode } from './data.mjs';

const ids = items => items.map(a => a.id);
const handler = createCatalogHandler({ assets, snapshot: 'release-1' });
const fetchApi = (url, options) => handler(new Request(url, options));
const makeClient = fetch => createCatalogClient({ baseUrl: 'https://catalog.test/', fetch });
const page = (items, total, nextCursor) => Response.json({ items, total, nextCursor });

test('filtros normalizados, orden estable y entrada inmutable', () => {
  const copy = structuredClone(assets);
  for (const asset of copy) Object.freeze(asset); Object.freeze(copy);
  const result = queryCatalog(copy, { q: '  MAR ', type: 'video', limit: 1 }, 'release-1');
  assert.deepEqual(ids(result.items), ['a']); assert.equal(result.total, 2); assert.ok(result.nextCursor);
  assert.deepEqual(copy, assets);
  assert.deepEqual(ids(queryCatalog(assets, { q: 'Cafe\u0301' }).items), ['c']);
});

test('paginación completa sin duplicados y tamaño de página variable', () => {
  const one = queryCatalog(assets, { limit: 2 }, 'release-1');
  const two = queryCatalog(assets, { limit: 1, cursor: one.nextCursor }, 'release-1');
  const three = queryCatalog(assets, { limit: 2, cursor: two.nextCursor }, 'release-1');
  assert.deepEqual(ids([...one.items, ...two.items, ...three.items]), ['a', 'b', 'e', 'c', 'd']);
  assert.equal(three.nextCursor, null); assert.equal(three.total, 5);
});

test('consulta vacía devuelve un contrato válido', () => {
  assert.deepEqual(queryCatalog(assets, { q: 'ausente' }), { items: [], total: 0, nextCursor: null });
});

test('límites y tipos inválidos fallan explícitamente', () => {
  for (const limit of [0, -1, 51, 2.5, '', '2.5', 'x', true]) assert.throws(() => queryCatalog(assets, { limit }), errorCode('INVALID_QUERY', 400));
  assert.throws(() => queryCatalog(assets, { type: 'other' }), errorCode('INVALID_QUERY', 400));
  assert.equal(queryCatalog(assets, { limit: '2' }).items.length, 2);
});

test('cursor ligado a snapshot y filtros, con ancla válida', () => {
  const first = queryCatalog(assets, { type: 'video', limit: 1 }, 'release-1');
  assert.throws(() => queryCatalog(assets, { type: 'video', cursor: first.nextCursor }, 'release-2'), errorCode('STALE_CURSOR', 409));
  assert.throws(() => queryCatalog(assets, { type: 'audio', cursor: first.nextCursor }, 'release-1'), errorCode('INVALID_CURSOR', 400));
  const parsed = decodeCursor(first.nextCursor);
  assert.equal(parsed.v, 1); assert.equal(parsed.snapshot, 'release-1');
  assert.equal(parsed.queryHash, createHash('sha256').update(JSON.stringify({ q: '', type: 'video' })).digest('hex'));
  const missing = encodeCursor({ ...parsed, after: { ...parsed.after, id: 'not-present' } });
  assert.throws(() => queryCatalog(assets, { type: 'video', cursor: missing }, 'release-1'), errorCode('INVALID_CURSOR', 400));
});

test('cursor rechaza codificación, JSON y campos inválidos', () => {
  const valid = decodeCursor(queryCatalog(assets, { limit: 1 }).nextCursor);
  const token = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  for (const invalid of ['???', '', 'e30', 'null', token({ ...valid, v: 2 }), token({ ...valid, queryHash: 'bad' }), token({ ...valid, after: { id: '', createdAt: 'yesterday' } })]) {
    assert.throws(() => decodeCursor(invalid), errorCode('INVALID_CURSOR', 400));
  }
});

test('API: filtro y errores JSON con status correctos', async () => {
  const good = await handler(new Request('https://catalog.test/assets?q=MAR&type=video&limit=1'));
  assert.equal(good.status, 200); assert.deepEqual(ids((await good.json()).items), ['a']);
  for (const suffix of ['?limit=0', '?limit=1&limit=2', '?surprise=1']) {
    const bad = await handler(new Request(`https://catalog.test/assets${suffix}`));
    assert.equal(bad.status, 400); assert.equal((await bad.json()).error.code, 'INVALID_QUERY');
  }
});

test('API: método y ruta desconocida', async () => {
  const method = await handler(new Request('https://catalog.test/assets', { method: 'POST' }));
  assert.equal(method.status, 405); assert.equal(method.headers.get('Allow'), 'GET');
  assert.equal((await method.json()).error.code, 'METHOD_NOT_ALLOWED');
  const missing = await handler(new Request('https://catalog.test/missing'));
  assert.equal(missing.status, 404); assert.equal((await missing.json()).error.code, 'NOT_FOUND');
});

test('API: una excepción interna no filtra detalles ni inventa éxito', async () => {
  const explosive = new Proxy([], { get() { throw new Error('SECRET_INTERNAL_DETAIL'); } });
  const response = await createCatalogHandler({ assets: explosive })(new Request('https://catalog.test/assets'));
  assert.equal(response.status, 500); const text = await response.text();
  assert.match(text, /INTERNAL_ERROR/); assert.doesNotMatch(text, /SECRET_INTERNAL_DETAIL/);
});

test('cliente recorre la API completa y conserva filtros y objetos del llamador', async () => {
  const query = Object.freeze({ q: ' mar ', type: 'video', limit: 1 });
  const controller = new AbortController(); const urls = [];
  const client = makeClient(async (url, options) => { urls.push(new URL(url)); assert.equal(options.signal, controller.signal); return fetchApi(url, options); });
  assert.deepEqual(ids(await client.listAllAssets(query, { signal: controller.signal })), ['a', 'b']);
  assert.equal(urls.length, 2); assert.equal(urls[1].searchParams.get('q'), ' mar ');
  assert.equal(urls[1].searchParams.get('type'), 'video');
});

test('cliente con baseUrl sin slash final y consulta con caracteres especiales', async () => {
  let seen;
  const client = createCatalogClient({ baseUrl: 'https://catalog.test', fetch: async url => { seen = new URL(url); return page([], 0, null); } });
  await client.listAllAssets({ q: 'café & sol', limit: 3 });
  assert.equal(seen.pathname, '/assets'); assert.equal(seen.searchParams.get('q'), 'café & sol');
});

test('cliente propaga HTTP, red y abort sin devolver vacíos', async () => {
  await assert.rejects(makeClient(async () => Response.json({ error: { code: 'STALE_CURSOR', message: 'Otra versión' } }, { status: 409 })).listAllAssets(), errorCode('STALE_CURSOR', 409));
  const network = new Error('network-down');
  await assert.rejects(makeClient(async () => { throw network; }).listAllAssets(), error => error === network);
  const abort = new DOMException('abort', 'AbortError');
  await assert.rejects(makeClient(async () => { throw abort; }).listAllAssets(), error => error === abort);
});

test('cliente abortado previamente no llama a fetch', async () => {
  const controller = new AbortController(); const reason = new Error('stop'); controller.abort(reason);
  let calls = 0;
  await assert.rejects(makeClient(async () => { calls++; return page([], 0, null); }).listAllAssets({}, { signal: controller.signal }), error => error === reason);
  assert.equal(calls, 0);
});

test('cliente detecta loop antes de una tercera petición', async () => {
  let calls = 0;
  const client = makeClient(async () => page([assets[calls++]], 10, 'same-cursor'));
  await assert.rejects(client.listAllAssets(), errorCode('PAGINATION_LOOP', 502)); assert.equal(calls, 2);
});

test('cliente rechaza IDs duplicados entre páginas', async () => {
  let calls = 0;
  const client = makeClient(async () => page([assets[0]], 2, calls++ === 0 ? 'next' : null));
  await assert.rejects(client.listAllAssets(), errorCode('DUPLICATE_ASSET', 502));
});

test('cliente valida respuestas incompletas, HTML y tipos inválidos', async () => {
  const invalid = [
    { items: null, total: 0, nextCursor: null }, { items: [], total: -1, nextCursor: null },
    { items: [], total: 0, nextCursor: 42 }, { items: [{}], total: 1, nextCursor: null },
    { items: [], total: 2, nextCursor: null },
  ];
  for (const body of invalid) await assert.rejects(makeClient(async () => Response.json(body)).listAllAssets(), errorCode('INVALID_RESPONSE', 502));
  await assert.rejects(makeClient(async () => new Response('<html>bad</html>')).listAllAssets(), errorCode('INVALID_RESPONSE', 502));
});

test('cliente rechaza cambios de total y límites agotados sin entregar parcial', async () => {
  let calls = 0;
  const client = makeClient(async () => calls++ === 0 ? page([assets[0]], 3, 'next') : page([assets[1]], 2, null));
  await assert.rejects(client.listAllAssets(), errorCode('INVALID_RESPONSE', 502));
  await assert.rejects(makeClient(async () => page([assets[0]], 10, 'next')).listAllAssets({}, { maxPages: 1 }), errorCode('PAGE_LIMIT', 502));
  for (const maxPages of [0, -1, 1.5, '2']) await assert.rejects(makeClient(async () => page([], 0, null)).listAllAssets({}, { maxPages }), errorCode('INVALID_QUERY', 400));
});
