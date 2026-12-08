import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { toSession, toSessionTree, isArchived, effortsFor, modelsNote, formatDuration, formatCost, part } = await loadModule('../src/renderer/data/session-adapter.ts');
const { sessionsView } = await loadModule('../src/renderer/data/session-ops.ts');
const { compactionFailure } = await loadModule('../src/renderer/data/session-adapter.ts');
const { sessionMenu } = await loadModule('../src/renderer/mesa/session/model.ts');

const chat = (fields = {}) => ({ provider: 'claude', running: false, messages: [], queue: [], ...fields });
const doc = (fields = {}, side) => ({ id: 's', title: 'Sesión', chat: chat(fields), ...(side ? { side } : {}) });
const reply = (parts, fields = {}) => ({ id: 'a', role: 'assistant', status: 'done', parts, ...fields });

test('un subagente del host (herramienta con agent) se pinta como AgentPart con sus pasos', () => {
  const tool = { type: 'tool', id: 't1', name: 'Agent', detail: 'Buscar usos', status: 'running', agent: { type: 'Explore', prompt: 'Busca usos de toSession', text: 'Encontré 3', model: 'claude-haiku', total: 55, steps: [{ id: 'x', name: 'Grep', detail: 'toSession', status: 'done' }, { id: 'y', name: 'Read', detail: '', status: 'running' }] } };
  const [agent] = toSession(doc({ running: true, messages: [reply([tool], { status: 'streaming' })] })).messages[0].parts;
  assert.deepEqual(agent, { type: 'agent', id: 't1', kind: 'Explore', prompt: 'Busca usos de toSession', status: 'running', total: 55, text: 'Encontré 3', model: 'claude-haiku',
    steps: [{ id: 'x', name: 'Grep', detail: 'toSession', status: 'done' }, { id: 'y', name: 'Read', detail: '', status: 'running' }] });
  // Sin tipo ni prompt (Codex spawn_agent): se dice «Subagente» y se usa la descripción de la llamada.
  const bare = part({ type: 'tool', id: 't2', name: 'spawn_agent', detail: 'Revisar', status: 'done', agent: { steps: [], total: 0 } });
  assert.equal(bare.kind, 'Subagente'); assert.equal(bare.prompt, 'Revisar'); assert.equal(bare.total, 0);
  assert.throws(() => part({ type: 'tool', id: 't3', name: 'Agent', detail: '', status: 'done', agent: { steps: [{ id: 'z', name: 'Bash', status: 'pending' }] } }), /estado de mensaje no soportado/);
});

test('una edición conserva las líneas que cambió y una parte desconocida se dice, no se oculta', () => {
  const edit = part({ type: 'tool', id: 'e', name: 'Edit', detail: 'a.ts', status: 'done', output: 'ok', diff: { added: 3, removed: 1 }, change: { before: 'x', after: 'y' } });
  assert.deepEqual(edit, { type: 'tool', id: 'e', name: 'Edit', detail: 'a.ts', status: 'done', output: 'ok', diff: { added: 3, removed: 1 } });
  assert.equal(part({ type: 'tool', id: 'r', name: 'Read', detail: 'a.ts', status: 'done', diff: { added: 'x' } }).diff, undefined);
  assert.deepEqual(part({ type: 'image', path: '/tmp/a.png' }), { type: 'notice', text: 'Parte del host aún no representada: image' });
});

test('medidor de contexto y coste: solo lo que el motor midió', () => {
  const none = toSession(doc({ meta: { model: 'claude-fable' } }));
  assert.equal(none.context, undefined); assert.equal(none.cost, undefined);
  const noWindow = toSession(doc({ meta: { contextTokens: 42_000 } }));
  assert.deepEqual(noWindow.context, { tokens: 42_000 });
  const full = toSession(doc({ meta: { contextTokens: 120_000, contextWindow: 200_000, costUsd: 1.234 } }));
  assert.deepEqual(full.context, { tokens: 120_000, window: 200_000 }); assert.equal(full.cost, '1.23 USD');
  assert.equal(toSession(doc({ meta: { contextTokens: 0, contextWindow: 200_000, costUsd: 0 } })).context, undefined);
  assert.equal(formatCost(0.004), '< 0.01 USD');
  assert.equal(formatDuration(42_400), '42 s'); assert.equal(formatDuration(192_000), '3 min 12 s'); assert.equal(formatDuration(120_000), '2 min');
});

test('el error, la hora y el uso de un turno llegan al mensaje', () => {
  const session = toSession(doc({ messages: [reply([{ type: 'text', text: 'hola' }], { status: 'error', error: 'Límite alcanzado', createdAt: '2026-12-07T19:04:00', usage: { durationMs: 61_000, costUsd: 0.5, outputTokens: 10 } }), { id: 'u', role: 'user', parts: [{ type: 'text', text: 'x' }] }] }));
  assert.equal(session.messages[0].error, 'Límite alcanzado'); assert.equal(session.messages[0].at, '19:04');
  assert.deepEqual(session.messages[0].usage, { duration: '1 min 1 s', cost: '0.50 USD' });
  assert.deepEqual(Object.keys(session.messages[1]).sort(), ['id', 'parts', 'role', 'status']);
});

test('cola en pausa, compactación, plan, relevo y archivada salen del host', () => {
  const queue = [{ id: 'q', text: 'luego' }];
  assert.equal(toSession(doc({ queue })).queuePaused, true);
  assert.equal(toSession(doc({ queue, running: true })).queuePaused, undefined);
  assert.equal(toSession(doc({ operation: 'compact', running: true })).compacting, true);
  assert.equal(toSession(doc({ operation: 'capabilities' })).compacting, undefined);
  const plan = { title: 'Migración', chain: true, phases: [{ key: 'a', title: 'Leer', status: 'done', note: 'ok' }, { key: 'b', title: 'Cambiar', status: 'running', taskId: 'task_12345678' }] };
  const session = toSession(doc({}, { plan, relay: { to: 'codex', status: 'done' }, hidden: true, agents: [{ id: 'root', status: 'running' }, { id: 'sub', parentId: 'root', name: 'Explore', status: 'interrupted', model: 'haiku', activity: 'Grep' }] }));
  assert.deepEqual(session.plan, [{ id: 'a', title: 'Leer', status: 'done' }, { id: 'b', title: 'Cambiar', status: 'running' }]);
  assert.deepEqual(session.quota, { state: 'rerouted', to: 'Codex' });
  assert.equal(toSession(doc({}, { relay: { to: 'codex', status: 'failed', error: 'x' } })).quota, undefined, 'un relevo fallido no se pinta como hecho');
  assert.equal(isArchived(doc({}, { hidden: true })), true); assert.equal(isArchived(doc()), false);
  const tree = toSessionTree(doc({}, { plan, agents: [{ id: 'root', status: 'running' }, { id: 'sub', parentId: 'root', name: 'Explore', status: 'interrupted', model: 'haiku', activity: 'Grep' }] }));
  assert.equal(tree.planTitle, 'Migración'); assert.equal(tree.chain, true);
  assert.deepEqual(tree.phases[1], { id: 'b', title: 'Cambiar', status: 'running', taskId: 'task_12345678' });
  assert.deepEqual(tree.launches, [{ kind: 'subagent', id: 'sub', title: 'Explore', agent: 'Explore', status: 'stopped', activity: 'Grep', model: 'haiku' }]);
  assert.equal(toSessionTree(doc({}, { agents: [{ id: 'root', status: 'running' }] })), undefined, 'la sesión misma no es un subagente');
  assert.equal(toSessionTree(doc()), undefined);
});

test('la vista de sesiones separa las archivadas y lleva los árboles', () => {
  const view = sessionsView({ sessions: [doc({}, { hidden: true }), { ...doc({}, { agents: [{ id: 'sub', parentId: 'r', status: 'done' }] }), id: 't' }] });
  assert.deepEqual(view.archived, [{ id: 's', title: 'Sesión', provider: 'claude' }]);
  assert.deepEqual(Object.keys(view.trees), ['t']);
  assert.deepEqual(view.extras, { providers: null, catalogs: {}, defaultPermissionMode: null });
});

test('esfuerzo de OpenCode = variantes del modelo elegido; el motivo de un catálogo fallido se dice', () => {
  const extras = { providers: null, defaultPermissionMode: null, catalogs: { opencode: { variants: { 'openai/gpt': ['low', 'high'] } }, codex: { error: 'Codex está deshabilitado' } } };
  assert.equal(effortsFor({ provider: 'claude' }, extras), undefined);
  assert.deepEqual(effortsFor({ provider: 'opencode', model: { requested: 'openai/gpt' } }, extras), ['low', 'high']);
  assert.deepEqual(effortsFor({ provider: 'opencode', model: { requested: 'otro/modelo' } }, extras), []);
  assert.deepEqual(effortsFor({ provider: 'opencode', model: { observed: 'openai/gpt' } }, extras), [], 'sin modelo elegido no se ofrece variante');
  assert.deepEqual(effortsFor({ provider: 'opencode', model: { requested: 'openai/gpt' } }, undefined), []);
  assert.equal(modelsNote('codex', extras), 'Codex está deshabilitado');
  assert.equal(modelsNote('opencode', extras), undefined); assert.equal(modelsNote('claude', extras), undefined); assert.equal(modelsNote('terminal', extras), undefined);
});

test('el menú de la sesión no ofrece lo que el host rechazaría', () => {
  const ids = (session, facts = { compaction: true, archived: 0 }) => sessionMenu({ provider: 'claude', messages: [{}], queue: [], ...session }, facts).filter(item => !item.isDisabled).map(item => item.id);
  // Vigilar: sin dato de la preferencia no se ofrece; con él, el texto dice lo que hará.
  const watch = watched => sessionMenu({ provider: 'claude', messages: [], queue: [] }, { compaction: true, archived: 0, ...(watched === undefined ? {} : { watched }) }).find(item => item.id === 'watch')?.label;
  assert.deepEqual([watch(undefined), watch(true), watch(false)], [undefined, 'Dejar de vigilar', 'Volver a vigilar']);
  assert.deepEqual(ids({}), ['rename', 'clear', 'compact', 'archive']);
  assert.deepEqual(ids({ running: true }), ['rename', 'archive']);
  assert.deepEqual(ids({ messages: [] }), ['rename', 'archive']);
  assert.deepEqual(ids({ queue: [{ id: 'q', text: 'x' }] }), ['rename', 'resume', 'clear', 'archive']);
  assert.deepEqual(ids({ provider: 'codex' }, { compaction: false, archived: 2 }), ['rename', 'clear', 'continue', 'archive', 'archived']);
});

test('una compactación fallida se dice en el hilo hasta que la conversación sigue', () => {
  const chat = (compactions, messages = [{ id: 'm1', role: 'assistant', parts: [], createdAt: '2026-12-07T19:00:00.000Z' }], operation = null) => ({ provider: 'claude', running: false, operation, messages, queue: [], ...(compactions ? { compactions } : {}) });
  const failed = { id: 'c2', status: 'error', error: 'El proveedor cerró la sesión.', startedAt: '2026-12-07T19:10:00.000Z', finishedAt: '2026-12-07T19:12:00.000Z' };
  assert.equal(compactionFailure(chat(undefined)), undefined);
  assert.equal(compactionFailure(chat([{ id: 'c1', status: 'done' }])), undefined);
  assert.equal(compactionFailure(chat([failed, { id: 'c3', status: 'done' }])), undefined, 'solo cuenta la última');
  assert.equal(compactionFailure(chat([{ id: 'c1', status: 'cancelled', error: 'aborted' }])), undefined, 'cancelarla no es un fallo');
  const failure = compactionFailure(chat([{ id: 'c1', status: 'done' }, failed]));
  assert.equal(failure.reason, 'El proveedor cerró la sesión');
  assert.match(failure.at, /^\d\d:\d\d$/);
  // Un mensaje posterior al fallo lo da por visto; sin fechas que comparar, se enseña.
  assert.equal(compactionFailure(chat([failed], [{ id: 'm2', role: 'user', parts: [], createdAt: '2026-12-07T19:13:00.000Z' }])), undefined);
  assert.deepEqual(compactionFailure(chat([{ id: 'c1', status: 'error' }], [])), { reason: 'el host no dio el motivo' });
  const document = chatDocument => ({ id: 's', title: 'Sesión', chat: chatDocument });
  assert.deepEqual(toSession(document(chat([failed]))).compactionFailed, failure);
  assert.equal(toSession(document(chat([failed], undefined, 'compact'))).compactionFailed, undefined, 'mientras se reintenta manda «Compactando»');
  assert.equal(toSession(document(chat([{ id: 'c1', status: 'done' }]))).compactionFailed, undefined);
});
