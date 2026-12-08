import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { parseProviders, watchLimits } = await loadModule('../src/main/limits.ts');

const wire = { providers: [
  { id: 'claude', label: 'Claude', connected: true, notices: [{ kind: '5-hour', count: 2, resetsAt: '2026-12-07T22:00:00.000Z', active: true }] },
  { id: 'codex', label: 'Codex', connected: true, usedPercent: 88, windowMinutes: 10080, resetsAt: null },
] };

test('parseProviders conserva lo que trae el harness y no inventa porcentajes', () => {
  assert.deepEqual(parseProviders(wire), wire.providers);
  assert.deepEqual(parseProviders({ providers: [{ id: 'claude', label: 'Claude', connected: false }] }), [{ id: 'claude', label: 'Claude', connected: false }]);
});

test('parseProviders rechaza formas inválidas en vez de corregirlas', () => {
  for (const bad of [null, {}, { providers: [{ id: 'x' }] }, { providers: [{ id: 'x', label: 'X', connected: true, usedPercent: '9' }] },
    { providers: [{ id: 'x', label: 'X', connected: true, notices: [{ kind: 'daily', count: 1 }] }] }]) assert.throws(() => parseProviders(bad));
});

function backend(body) {
  const calls = [];
  const fetch = async (_url, request) => {
    if (request.method === 'DELETE') return new Response(null, { status: 204 });
    const message = JSON.parse(request.body); calls.push(message);
    if (message.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const result = message.method === 'initialize' ? { serverInfo: { version: 'test' } } : body(message);
    return Response.json({ jsonrpc: '2.0', id: message.id, ...(result.error ? { error: result.error } : { result }) }, { headers: { 'mcp-session-id': 's' } });
  };
  return { fetch, calls };
}
const locate = async () => ({ url: 'http://127.0.0.1/mcp', token: 't', workspace: '/repo' });

test('watchLimits publica el uso, lo refresca y publica null si el harness no tiene la herramienta', async t => {
  let failing = false;
  const server = backend(() => failing ? { error: { message: 'Herramienta desconocida: limits' } } : { content: [{ type: 'text', text: JSON.stringify(wire) }] });
  const seen = [];
  const watch = watchLimits({ providers: value => seen.push(value) }, { locate, fetch: server.fetch, refreshMs: 5, retryMs: 5 });
  t.after(() => watch.stop());
  await until(() => seen.length >= 2);
  assert.deepEqual(seen[0], wire.providers);
  assert.deepEqual(server.calls.find(call => call.method === 'tools/call').params, { name: 'limits', arguments: { workspace: '/repo' } });
  failing = true;
  await until(() => seen.includes(null));
});

test('watchLimits espera a una lectura lenta: limits recorre transcripciones y no caduca a los 15 s del transporte', async t => {
  const timeouts = [];
  const timeout = AbortSignal.timeout;
  AbortSignal.timeout = ms => { timeouts.push(ms); return timeout.call(AbortSignal, ms); };
  t.after(() => { AbortSignal.timeout = timeout; });
  const server = backend(() => ({ content: [{ type: 'text', text: JSON.stringify(wire) }] }));
  const seen = [];
  const watch = watchLimits({ providers: value => seen.push(value) }, { locate, fetch: server.fetch, refreshMs: 60_000 });
  await until(() => seen.length >= 1);
  await watch.stop();
  assert.ok(timeouts.filter(ms => ms !== 1000).every(ms => ms === 60_000), `timeouts: ${timeouts}`);
});
