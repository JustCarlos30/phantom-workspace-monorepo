import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { createWorkspaceSource, toSession } = await loadModule('../src/renderer/data/workspace.ts');
const session = { id: 's', title: 'Real', chat: { provider: 'claude', running: false, messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'hola' }] }], queue: [] } };

test('las órdenes esperan al host y no fabrican mensajes, ids ni sesiones', async () => {
  let receive, resolveSnapshot, finish;
  const calls = [], observed = [];
  let pushLimits;
  const source = createWorkspaceSource({
    limits: { onUpdate: fn => { pushLimits = fn; return () => {}; }, snapshot: async () => [{ id: 'codex', label: 'Codex', connected: true, usedPercent: 42 }] },
    harness: { onUpdate: () => () => {}, snapshot: async () => ({ protocol: 1, revision: 0, status: { state: 'connecting' }, tasks: [], replace: true }) },
    workspace: {
      onUpdate: fn => { receive = fn; return () => {}; }, snapshot: () => new Promise(resolve => { resolveSnapshot = resolve; }),
      createSession: async () => session,
      command: (id, command) => { calls.push({ id, command }); return new Promise(resolve => { finish = resolve; }); },
    },
  });
  const providers = [];
  const off = source.connect({ tasks() {}, harness() {}, providers: value => providers.push(value), patchSession: () => assert.fail('cambio de sesión simulado'), workspace: (project, sessions, status, models) => observed.push({ project, sessions, status, models }) });
  const state = (revision, title) => ({ revision, status: { state: 'connected' }, project: { id: 'p', path: '/p', name: 'p', branch: 'main' }, sessions: [{ ...session, title }], models: revision === 2 ? { claude: ['opus', 'sonnet'], codex: ['gpt-test'] } : {} });
  receive(state(2, 'Nueva'));
  resolveSnapshot(state(1, 'Vieja')); await Promise.resolve();
  assert.equal(observed.at(-1).sessions[0].title, 'Nueva');
  assert.deepEqual(observed.at(-1).models, { claude: ['opus', 'sonnet'], codex: ['gpt-test'] });
  assert.deepEqual(source.models, {}, 'en modo host no hay catálogo hasta que el host lo publica');
  const pending = source.send('s', 'pedido');
  assert.equal(observed.length, 1);
  assert.deepEqual(calls, [{ id: 's', command: { type: 'send', text: 'pedido' } }]);
  finish(); await pending;
  assert.equal((await source.createSession('Nombre')).id, 's');
  assert.deepEqual(source.sessions, []); assert.deepEqual(source.projects, []); assert.equal(source.mode, 'host');
  await Promise.resolve(); await Promise.resolve();
  pushLimits(null);
  assert.deepEqual(providers, [[{ id: 'codex', label: 'Codex', connected: true, usedPercent: 42 }], null]);
  off(); receive(state(3, 'Tarde')); assert.equal(observed.length, 1);
});

test('representa el streaming real y conserva contenido del host sin tratarlo como HTML', () => {
  const value = toSession({ ...session, chat: { ...session.chat, running: true, messages: [{ id: 'r', role: 'assistant', status: 'streaming', parts: [{ type: 'text', text: '<script>texto</script>' }] }] } });
  assert.equal(value.running, true); assert.equal(value.messages[0].status, 'streaming');
  assert.deepEqual(value.messages[0].parts, [{ type: 'text', text: '<script>texto</script>' }]);
});

test('un estado desconocido no se transforma en permiso pendiente ni herramienta en ejecución', () => {
  for (const type of ['tool', 'permission', 'question']) {
    assert.throws(() => toSession({ ...session, chat: { ...session.chat, messages: [{ id: 'r', role: 'assistant', status: 'done', parts: [{ type, id: 'x', name: 'Bash', tool: 'Bash', detail: 'comando', status: 'new-state' }] }] } }), /no soportado/);
  }
});

test('el nodo recibe el modelo pedido, el observado y el esfuerzo del proveedor activo', () => {
  const value = toSession({ ...session, chat: { ...session.chat, model: 'sonnet', reasoning: { claude: 'high', codex: 'low' }, meta: { model: 'claude-sonnet-observado' } } });
  assert.deepEqual(value.model, { requested: 'sonnet', observed: 'claude-sonnet-observado', effort: 'high' });
  assert.deepEqual(toSession(session).model, {});
});
