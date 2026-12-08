import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { SessionHost, sideOf, sessionActionSchema, sessionProviderSchema, permissionDefaultSchema } = await loadModule('../src/main/session-host.ts');

function fake(replies = {}) {
  const calls = [];
  return { calls, request: async (method, payload) => { calls.push({ method, payload }); const reply = replies[method]; if (reply instanceof Error) throw reply; return typeof reply === 'function' ? reply(payload) : reply ?? { ok: true }; } };
}
const node = (data = {}) => ({ id: 'n1', title: 'Sesión', data: { chat: { provider: 'claude' }, ...data } });

test('cada orden fuera del turno es el RPC del host que le corresponde', async () => {
  const rpc = fake({ 'chat.queue.remove': { ok: true, text: 'lo que esperaba' } });
  const host = new SessionHost(rpc, () => {});
  const base = { workspaceId: 'w', nodeId: 'n1' };
  assert.deepEqual(await host.action('w', node(), { type: 'rename', title: 'Otro nombre' }), {});
  await host.action('w', node({ x: 1 }), { type: 'archive' });
  await host.action('w', node({ hidden: true, x: 1 }), { type: 'restore' });
  await host.action('w', node(), { type: 'queueSend', id: 'q1' });
  await host.action('w', node(), { type: 'queueSend' });
  assert.deepEqual(await host.action('w', node(), { type: 'queueTake', id: 'q2' }), { text: 'lo que esperaba' });
  await host.action('w', node(), { type: 'clear' });
  await host.action('w', node(), { type: 'continue', summary: 'Resumen' });
  await host.action('w', node(), { type: 'resetModel' });
  await host.action('w', node(), { type: 'resetEffort' });
  await host.setDefaultPermissionMode('w', 'auto');
  await host.setDefaultPermissionMode('w', null);
  assert.deepEqual(rpc.calls, [
    { method: 'node.update', payload: { workspaceId: 'w', id: 'n1', patch: { title: 'Otro nombre' } } },
    // node.update sustituye data entero: va el vigente con el cambio.
    { method: 'node.update', payload: { workspaceId: 'w', id: 'n1', patch: { data: { chat: { provider: 'claude' }, x: 1, hidden: true } } } },
    { method: 'node.update', payload: { workspaceId: 'w', id: 'n1', patch: { data: { chat: { provider: 'claude' }, hidden: false, x: 1 } } } },
    { method: 'chat.queue.send', payload: { ...base, id: 'q1' } },
    { method: 'chat.queue.send', payload: base },
    { method: 'chat.queue.remove', payload: { ...base, id: 'q2' } },
    { method: 'chat.clear', payload: base },
    { method: 'chat.continue', payload: { ...base, summary: 'Resumen' } },
    { method: 'chat.configure', payload: { ...base, model: null } },
    { method: 'chat.configure', payload: { ...base, reasoning: null } },
    { method: 'workspace.update', payload: { id: 'w', patch: { sessionDefaults: { permissionMode: 'auto' } } } },
    { method: 'workspace.update', payload: { id: 'w', patch: { sessionDefaults: null } } },
  ]);
  assert.equal(host.extras().defaultPermissionMode, null);
});

test('compactar informa el rechazo inmediato y no espera al final de una compactación larga', async () => {
  const refused = new SessionHost(fake({ 'chat.compact': new Error('Vacía o resuelve la cola antes de compactar') }), () => {});
  await assert.rejects(refused.action('w', node(), { type: 'compact' }), /Vacía o resuelve la cola/);
  let finish;
  const slow = new SessionHost(fake({ 'chat.compact': () => new Promise(resolve => { finish = resolve; }) }), () => {});
  const started = Date.now();
  assert.deepEqual(await slow.action('w', node(), { type: 'compact' }), {});
  assert.ok(Date.now() - started < 5000); finish({});
});

test('lee permisos predeterminados, trazas por nodo y proveedores disponibles sin frenar la relectura', async () => {
  let changed = 0, providers;
  const rpc = fake({
    'agent.traces.list': { items: [
      { id: 'root', nodeId: 'n1', parentId: null, name: null, status: 'running', currentActivity: null },
      { id: 'sub', nodeId: 'n1', parentId: 'root', name: 'Explore', status: 'completed', model: 'haiku', taskId: null, currentActivity: { text: null, tool: 'Grep' } },
      { id: 'otro', nodeId: 'n2', parentId: null, status: 'unknown' },
    ] },
    'providers.list': () => new Promise(resolve => { providers = resolve; }),
  });
  const host = new SessionHost(rpc, () => { changed += 1; });
  await host.observe('w', { sessionDefaults: { permissionMode: 'full' } });
  assert.equal(host.extras().defaultPermissionMode, 'full');
  assert.equal(host.extras().providers, null, 'aún no leídos: no se inventa una lista');
  assert.deepEqual(host.side(node({ hidden: true })).agents, [{ id: 'root', status: 'running' }, { id: 'sub', status: 'completed', parentId: 'root', name: 'Explore', model: 'haiku', activity: 'Grep' }]);
  assert.deepEqual(host.side({ id: 'n9', title: '', data: {} }).agents, []);
  providers({ providers: [{ id: 'claude', enabled: true, status: 'available' }, { id: 'codex', enabled: false, status: 'available' }, { id: 'opencode', enabled: true, status: 'unavailable' }] });
  await until(() => changed === 1);
  assert.deepEqual(host.extras().providers, ['claude']);
  await host.observe('w', {});
  assert.equal(host.extras().defaultPermissionMode, null);
  assert.equal(rpc.calls.filter(call => call.method === 'providers.list').length, 1, 'los proveedores no se releen en cada foto');
  host.reset();
  assert.deepEqual(host.extras(), { providers: null, catalogs: {}, defaultPermissionMode: null });
});

test('sin trazas o sin proveedores se dice el motivo en vez de fingir un dato', async () => {
  let changed = 0;
  const host = new SessionHost(fake({ 'agent.traces.list': new Error('Las trazas no están disponibles'), 'providers.list': new Error('Host ocupado') }), () => { changed += 1; });
  await host.observe('w', {});
  await until(() => changed === 1);
  assert.equal(host.side(node()).agents, undefined);
  assert.equal(host.extras().providers, null); assert.equal(host.extras().providersError, 'Host ocupado');
});

test('catálogo: variantes por modelo o el motivo literal del fallo', () => {
  const host = new SessionHost(fake(), () => {});
  host.catalog('opencode', { provider: 'opencode', items: [{ id: 'a/b', group: 'a', variants: ['low', 'high'] }, { id: 'c/d' }] });
  host.catalogFailed('codex', new Error('Codex está deshabilitado en la política'));
  host.catalog('claude', { items: 'no es una lista' });
  assert.deepEqual(host.extras().catalogs, { opencode: { variants: { 'a/b': ['low', 'high'] } }, codex: { error: 'Codex está deshabilitado en la política' }, claude: { error: 'El host envió un catálogo de modelos no soportado' } });
});

test('lo que cuelga del nodo: un campo mal formado se omite sin tumbar la foto', () => {
  const plan = { title: 'Plan', chain: false, phases: [{ key: 'a', title: 'Uno', status: 'running', startedAt: '2026-12-07T00:00:00Z' }], source: 'agent', updatedAt: '2026-12-07T00:00:00Z' };
  assert.deepEqual(sideOf(node({ plan, relay: { to: 'codex', status: 'done', createdAt: 'x', brief: 'largo' }, hidden: true }), undefined),
    { hidden: true, plan: { title: 'Plan', chain: false, phases: [{ key: 'a', title: 'Uno', status: 'running' }] }, relay: { to: 'codex', status: 'done' } });
  assert.deepEqual(sideOf(node({ plan: { phases: 'mal' }, relay: 7, hidden: 'sí' }), []), { agents: [] });
});

test('el IPC rechaza órdenes, proveedores y modos fuera del contrato', () => {
  assert.equal(sessionActionSchema.parse({ type: 'rename', title: '  Nombre  ' }).title, 'Nombre');
  for (const bad of [{ type: 'rename', title: ' ' }, { type: 'rename', title: 'x'.repeat(121) }, { type: 'archive', extra: 1 }, { type: 'queueTake' }, { type: 'continue', summary: '' }, { type: 'shell', command: 'x' }])
    assert.throws(() => sessionActionSchema.parse(bad));
  assert.equal(sessionProviderSchema.parse('opencode'), 'opencode'); assert.throws(() => sessionProviderSchema.parse('terminal'));
  assert.equal(permissionDefaultSchema.parse(null), null); assert.throws(() => permissionDefaultSchema.parse('todo'));
});
