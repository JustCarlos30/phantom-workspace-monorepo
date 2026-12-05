import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { httpJson, assertModelAvailable } from '../src/opencode.mjs';
import { resultText } from '../src/runtime.mjs';

async function transport(t, handler) {
  const server = createServer(handler);
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const defaults = {
    base: `http://127.0.0.1:${server.address().port}`,
    directory: '/workspace/con espacios/á',
    auth: `Basic ${Buffer.from('phantom:password').toString('base64')}`,
    method: 'GET', route: '/session/test/message',
  };
  return options => httpJson({ ...defaults, ...options });
}

test('httpJson conserva método, autenticación, query y cuerpo JSON', async t => {
  const request = await transport(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      method: req.method, auth: req.headers.authorization, type: req.headers['content-type'],
      path: new URL(req.url, 'http://localhost').pathname,
      query: Object.fromEntries(new URL(req.url, 'http://localhost').searchParams),
      body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
    }));
  });
  const body = { parts: [{ text: 'Hola, 世界' }] };
  assert.deepEqual(await request({ method: 'POST', route: '/session/test/message?existing=yes&directory=old', body }), {
    method: 'POST', auth: `Basic ${Buffer.from('phantom:password').toString('base64')}`,
    type: 'application/json', path: '/session/test/message',
    query: { existing: 'yes', directory: '/workspace/con espacios/á' }, body,
  });
});

test('httpJson devuelve null para 204 sin intentar interpretar JSON', async t => {
  const request = await transport(t, (_req, res) => { res.writeHead(204); res.end(); });
  assert.equal(await request(), null);
});

test('httpJson incluye método, ruta, status y cuerpo en errores HTTP', async t => {
  const request = await transport(t, (_req, res) => { res.writeHead(500); res.end('fallo del agente'); });
  await assert.rejects(request({ method: 'POST' }), { message: 'OpenCode POST /session/test/message: 500 fallo del agente' });
});

test('httpJson permite cancelar durante una respuesta lenta', async t => {
  const controller = new AbortController();
  const request = await transport(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{"pending":');
    const timer = setTimeout(() => controller.abort(new Error('turno cancelado')), 50);
    t.after(() => clearTimeout(timer));
  });
  await assert.rejects(request({ signal: controller.signal }), error => {
    assert.match(error.message, /^OpenCode GET \/session\/test\/message: /);
    assert.equal(error.cause.code, 'ABORT_ERR');
    return true;
  });
});

test('httpJson espera cabeceras demoradas 1.5 s sin un headersTimeout corto', async t => {
  const request = await transport(t, (_req, res) => {
    const timer = setTimeout(() => res.end('{"completed":true}'), 1500);
    t.after(() => clearTimeout(timer));
  });
  assert.deepEqual(await request(), { completed: true });
});

test('httpJson respeta señales ya canceladas y conserva el prefijo de error', async t => {
  const request = await transport(t, (_req, res) => res.end('{}'));
  await assert.rejects(request({ signal: AbortSignal.abort() }), error => {
    assert.match(error.message, /^OpenCode GET \/session\/test\/message: /);
    assert.equal(error.cause.code, 'ABORT_ERR');
    return true;
  });
});

test('httpJson incluye el contexto de la petición ante un fallo de red', async t => {
  const request = await transport(t, req => req.socket.destroy());
  await assert.rejects(request(), error => {
    assert.match(error.message, /^OpenCode GET \/session\/test\/message: /);
    assert.equal(error.cause.code, 'ECONNRESET');
    return true;
  });
});

test('capacidades reales del motor rechazan proveedor desconectado y modelo ausente sin inferencia', async t => {
  for (const catalog of [
    { all: [], connected: [] },
    { all: [{ id: 'fixture', models: { model: {} } }], connected: [] },
    { all: [{ id: 'fixture', models: {} }], connected: ['fixture'] },
  ]) {
    const routes = [];
    const request = await transport(t, (req, res) => { routes.push([req.method, new URL(req.url, 'http://localhost').pathname]); res.end(JSON.stringify(catalog)); });
    await assert.rejects(assertModelAvailable({ request: (method, route, body, signal) => request({ method, route, body, signal }) }, 'fixture/model'), /model_unavailable: fixture\/model.*sin fallback ni reintento automático/);
    assert.deepEqual(routes, [['GET', '/provider']]);
  }
});

test('catálogo local no promete autorización remota; el modelo disponible conserva su selección', async () => {
  const calls = [];
  const engine = { request: async (...args) => { calls.push(args); return { all: [{ id: 'fixture', models: { 'model/alias': {} } }], connected: ['fixture'] }; } };
  await assertModelAvailable(engine, 'fixture/model/alias');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], '/provider');
  await assert.rejects(assertModelAvailable({ request: async () => ({ all: [] }) }, 'fixture/model'), /model_capabilities_unavailable/);
});

test('errores permanentes de cuenta/modelo son accionables; no se reinterpretan fallos transitorios', () => {
  for (const error of [
    { name: 'ModelNotFoundError', data: { modelID: 'missing' } },
    { name: 'ProviderAuthError', data: {} },
    { name: 'APIError', data: { statusCode: 403, message: 'account unsupported' } },
    { name: 'APIError', data: { statusCode: 400, message: 'unsupported_model' } },
    { name: 'APIError', data: { statusCode: 400, isRetryable: false, message: 'This model is not supported with this account' } },
  ]) assert.throws(() => resultText({ info: { error } }), /model_request_permanent:.*sin fallback ni reintento/);
  assert.throws(() => resultText({ info: { error: { name: 'APIError', data: { statusCode: 503 } } } }), /^Error: El motor reportó un error/);
});
