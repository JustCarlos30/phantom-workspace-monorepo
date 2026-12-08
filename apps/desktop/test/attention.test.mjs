import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { deriveAttention, AttentionController } = await loadModule('../src/main/attention.ts');
const { attentionAlerts } = await loadModule('../src/renderer/coordinator/alerts.ts');

const chatNode = (id, title, provider = 'claude') => ({ id, title, type: 'terminal', data: { chat: { provider } } });
const ptyNode = (id, title, agent) => ({ id, title, type: 'terminal', data: { sessionId: `pty-${id}`, ...(agent ? { agent } : {}) } });
const pending = part => ({ running: true, messages: [{ role: 'user', parts: [] }, { role: 'assistant', parts: [{ type: 'text', text: 'voy' }, part] }] });
const state = () => ({ workspaces: [
  { id: 'a', name: 'Alfa', canonicalPath: '/repos/alfa', nodes: [chatNode('a1', 'Login'), chatNode('a2', 'Docs', 'codex'), { id: 'z', title: 'Zona', type: 'zone', data: {} }] },
  { id: 'b', name: 'Beta', canonicalPath: '/repos/beta', nodes: [ptyNode('b1', 'Deploy'), ptyNode('b2', 'Migración', { status: 'blocked', step: 'Falta la credencial de staging', updatedAt: '2026-12-07T10:00:00.000Z' }), ptyNode('b3', 'Refactor', { status: 'review' }), ptyNode('b4', 'Vieja', { status: 'blocked' })] },
  { id: 'c', name: 'Gamma', canonicalPath: '/repos/gamma', nodes: [] },
] });
const terminals = () => new Map([['b', [
  { id: 'pty-b1', nodeId: 'b1', status: 'running', permission: { tool: 'Bash', detail: 'npm publish', at: '2026-12-07T11:00:00.000Z' } },
  { id: 'pty-b2', nodeId: 'b2', status: 'running' }, { id: 'pty-b3', nodeId: 'b3', status: 'running' },
  { id: 'pty-b4', nodeId: 'b4', status: 'lost' },
]]]);
const chats = () => new Map([
  ['a1', pending({ type: 'permission', id: 'r1', tool: 'Edit', detail: 'src/login.ts', status: 'pending' })],
  ['a2', pending({ type: 'question', id: 'q1', status: 'pending', questions: [{ question: '¿Uso\u202e la rama main?' }] })],
]);
const feed = () => ({ items: [
  { id: 'f1', workspaceId: 'c', title: 'Card A', reason: 'sin atender', at: '2026-12-05T00:00:00.000Z' },
  { id: 'f2', workspaceId: 'c', title: 'Card B', reason: 'presupuesto agotado', at: '2026-12-06T00:00:00.000Z' },
  { id: 'f3', workspaceId: 'a', title: 'Integrar login', reason: 'conflicto', at: '2026-12-06T00:00:00.000Z' },
  { id: 'f4', workspaceId: 'desconocido', title: 'Huérfana' },
] });

test('avisa de todos los proyectos, dice de cuál es cada aviso y pone primero lo que interrumpe', () => {
  const items = deriveAttention({ state: state(), terminals: terminals(), chats: chats(), feed: feed() });
  assert.deepEqual(items.map(item => [item.id, item.projectName, item.kind, item.notice]), [
    ['chat:a1', 'Alfa', 'permission', 'interrupt'], ['chat:a2', 'Alfa', 'question', 'interrupt'],
    ['terminal:b1', 'Beta', 'permission', 'interrupt'], ['terminal:b2', 'Beta', 'blocked', 'interrupt'],
    ['feed:a', 'Alfa', 'blocked', 'waits'], ['terminal:b3', 'Beta', 'review', 'waits'], ['feed:c', 'Gamma', 'blocked', 'waits'],
  ]);
  const by = id => items.find(item => item.id === id);
  assert.equal(by('chat:a1').ask, 'Edit: src/login.ts'); assert.equal(by('chat:a1').provider, 'claude');
  assert.equal(by('chat:a2').ask, '¿Uso la rama main?', 'los caracteres invisibles del host no llegan a la interfaz');
  assert.equal(by('terminal:b1').ask, 'Bash: npm publish'); assert.equal(by('terminal:b1').at, '2026-12-07T11:00:00.000Z');
  assert.equal(by('terminal:b2').ask, 'Falta la credencial de staging');
  assert.equal(by('feed:c').title, '2 tareas sin atender'); assert.equal(by('feed:c').ask, 'presupuesto agotado');
  assert.equal(by('feed:a').title, 'Integrar login');
});

test('no avisa de lo que ya no espera: turno terminado, decisión resuelta o terminal perdida', () => {
  const idle = new Map([['a1', { ...chats().get('a1'), running: false }], ['a2', pending({ type: 'permission', id: 'r', tool: 'Bash', detail: 'ls', status: 'allowed' })]]);
  const items = deriveAttention({ state: state(), terminals: new Map([['b', terminals().get('b').map(item => ({ ...item, status: 'exited' }))]]), chats: idle, feed: { items: [] } });
  assert.deepEqual(items, []);
});

test('la isla no repite las sesiones que la mesa ya pinta y nombra el proyecto de las demás', () => {
  const items = deriveAttention({ state: state(), terminals: terminals(), chats: chats(), feed: feed() });
  const alerts = attentionAlerts({ revision: 1, status: { state: 'connected' }, projects: [], items }, null, { activeProjectId: 'a', liveIds: new Set(['a1', 'a2']), now: Date.parse('2026-12-07T11:05:00.000Z') });
  assert.deepEqual(alerts.map(alert => alert.id), ['x-terminal:b1', 'x-terminal:b2', 'x-feed:a', 'x-terminal:b3', 'x-feed:c']);
  const deploy = alerts[0];
  assert.deepEqual([deploy.project, deploy.title, deploy.word, deploy.ask, deploy.action, deploy.agent, deploy.at, deploy.notice], ['Beta', 'Deploy', 'Permiso', 'Bash: npm publish', 'Ir al proyecto', 'Terminal', '5 min', 'interrupt']);
  assert.equal(alerts[2].action, 'Ver');
  assert.equal(deploy.choices, undefined, 'un permiso de otro proyecto no se contesta a ciegas desde el aviso');
});

test('el propio Phantom avisa cuando espera un permiso; lo delicado no ofrece «Siempre»', () => {
  const coordinator = danger => ({ revision: 1, phase: 'running', projectId: 'a', compactions: 0, chat: { provider: 'claude', queue: [], ...pending({ type: 'permission', id: 'r9', tool: 'Bash', detail: 'git push', status: 'pending', danger }) } });
  const [safe] = attentionAlerts(null, coordinator(false), { activeProjectId: 'a', liveIds: new Set() });
  assert.deepEqual([safe.id, safe.title, safe.word, safe.action, safe.choices.map(choice => choice.id)], ['x-coordinator', 'Phantom', 'Permiso', 'Permitir', ['always', 'deny']]);
  assert.deepEqual(attentionAlerts(null, coordinator(true), { activeProjectId: 'a', liveIds: new Set() })[0].choices.map(choice => choice.id), ['deny']);
});

test('relee solo lo que cambió, valida al host y no presenta avisos viejos tras un corte', async () => {
  const calls = [], published = [];
  let currentChats = chats(), fail = false;
  const rpc = { async request(method, payload = {}) {
    calls.push(method === 'chat.get' ? `chat.get:${payload.nodeId}` : method === 'terminal.list' ? `terminal.list:${payload.workspaceId}` : method);
    if (fail) throw new Error('Host sin conexión');
    if (method === 'state.get') return state();
    if (method === 'global.feed') return feed();
    if (method === 'terminal.list') return terminals().get(payload.workspaceId) ?? [];
    if (method === 'chat.get') return currentChats.get(payload.nodeId) ?? { running: false, messages: [] };
    throw new Error(`RPC inesperado ${method}`);
  } };
  const controller = new AttentionController(rpc, snapshot => published.push(snapshot), 5);
  controller.connection(true);
  await until(() => published.at(-1)?.status.state === 'connected');
  assert.deepEqual(calls.sort(), ['chat.get:a1', 'chat.get:a2', 'global.feed', 'state.get', 'terminal.list:b']);
  assert.equal(published.at(-1).items.length, 7);
  assert.deepEqual(published.at(-1).projects, [{ id: 'a', name: 'Alfa' }, { id: 'b', name: 'Beta' }, { id: 'c', name: 'Gamma' }]);
  assert.equal(controller.pathOf('b'), '/repos/beta'); assert.equal(controller.pathOf('nada'), undefined);

  calls.length = 0;
  currentChats = new Map([...currentChats, ['a1', { running: false, messages: [] }]]);
  for (let i = 0; i < 20; i += 1) controller.event({ type: 'chat.update', workspaceId: 'a', nodeId: 'a1' });
  controller.event({ type: 'terminal.output', workspaceId: 'b' });
  await until(() => !published.at(-1).items.some(item => item.id === 'chat:a1'));
  assert.deepEqual(calls, ['chat.get:a1'], 'veinte eventos de streaming son una sola relectura de esa conversación');

  const revision = published.at(-1).revision;
  controller.event({ type: 'chat.update', workspaceId: 'a', nodeId: 'a1' });
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(published.at(-1).revision, revision, 'sin cambios no se publica otra foto');

  controller.connection(false, 'Host desconectado');
  assert.deepEqual([published.at(-1).status, published.at(-1).items], [{ state: 'off', message: 'Host desconectado' }, []]);
  calls.length = 0;
  controller.connection(true);
  await until(() => published.at(-1).status.state === 'connected');
  assert.ok(calls.includes('chat.get:a2') && calls.includes('terminal.list:b'), 'tras reconectar se relee todo');
  controller.close();
});

test('una respuesta del host fuera de contrato deja los avisos vacíos y con el motivo', async () => {
  const published = [];
  const controller = new AttentionController({ request: async method => method === 'state.get' ? { workspaces: [{ id: 'a', nodes: 'x' }] } : { items: [] } }, snapshot => published.push(snapshot), 5);
  controller.connection(true);
  await until(() => published.at(-1)?.status.state === 'off');
  assert.deepEqual(published.at(-1).items, []);
  controller.close();
});
