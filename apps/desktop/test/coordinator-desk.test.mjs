import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { createCoordinatorDesk, coordinatorPending } = await loadModule('../src/renderer/coordinator/conversation.ts');
const { createWorkspaceSource } = await loadModule('../src/renderer/data/workspace.ts');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const user = (id, text) => ({ id, role: 'user', status: 'done', parts: [{ type: 'text', text }] });
const orders = list => '```phantom-mesa\n' + JSON.stringify({ orders: list }) + '\n```';

/** Puente del preload simulado: el estado solo cambia cuando el «main» publica una foto. */
function fakeBridge(initial) {
  let revision = 0, snapshot = initial ? { revision: ++revision, compactions: 0, projectId: 'p', ...initial } : null, listener = () => {}, attentionListener = () => {};
  const bridge = { sent: [], permissions: [], questions: [], opened: [], failSend: undefined,
    coordinator: {
      snapshot: async () => snapshot, onUpdate: fn => { listener = fn; return () => { listener = () => {}; }; },
      // Como el main real: tras `chat.send` la foto ya trae el turno en curso con el mensaje enviado.
      send: async text => {
        if (bridge.failSend) throw new Error(bridge.failSend);
        bridge.sent.push(text);
        snapshot = { ...snapshot, revision: ++revision, phase: 'running', chat: { provider: 'claude', running: true, queue: [], messages: [user(`u${revision}`, text), { id: `a${revision}`, role: 'assistant', status: 'streaming', parts: [] }] } };
      },
      stop: async () => {}, reset: async () => {},
      permission: async (id, decision) => { bridge.permissions.push([id, decision]); },
      question: async (id, answers) => { bridge.questions.push([id, answers]); },
    },
    attention: { snapshot: async () => ({ revision: 1, status: { state: 'connected' }, projects: [{ id: 'p2', name: 'Otro' }], items: [] }), onUpdate: fn => { attentionListener = fn; return () => {}; } },
    workspace: { openProject: async id => { bridge.opened.push(id); } },
    push(change) { snapshot = { ...snapshot, ...change, revision: ++revision }; listener(snapshot); },
    attention_: () => attentionListener,
  };
  return bridge;
}
function fakeMesa() {
  const calls = [];
  const record = name => async (...args) => { calls.push([name, ...args]); if (name === 'closeSession' && args[0] === 'rota') throw new Error('El host rechazó la operación'); };
  return { calls, port: {
    state: () => ({ project: { id: 'p', name: 'Proyecto', branch: 'main' }, sessions: [{ id: 's1', title: 'Login', agent: 'claude', state: 'Trabajando' }], tasks: [], spaces: [] }),
    fit: record('fit'), flyTo: record('flyTo'), openSession: record('openSession'), newSession: record('newSession'), openTask: record('openTask'), openReview: record('openReview'),
    goToSpace: record('goToSpace'), switchProject: record('switchProject'), sendTo: record('sendTo'), stopSession: record('stopSession'), closeSession: record('closeSession'),
  } };
}
function sink() {
  const events = [], steps = [];
  return { events, steps, reply: {
    open: () => events.push(['open']), step: (index, step) => { steps[index] = step; events.push(['step', index, step.label, step.command ?? null]); },
    settle: (index, outcome) => events.push(['settle', index, outcome]), close: text => events.push(['close', text]),
  } };
}
const turnOf = sent => /turno="([^"]+)"/.exec(sent)[1];
const idle = { phase: 'idle', chat: { provider: 'claude', running: false, messages: [], queue: [] } };

test('sin coordinador conectado lo dice y no envía ni fabrica respuesta', async () => {
  const bridge = fakeBridge({ phase: 'off', message: 'El host no está conectado', chat: null });
  const desk = createCoordinatorDesk(bridge), mesa = fakeMesa(), out = sink();
  desk.attach(mesa.port); await tick();
  desk.ask('hola', out.reply);
  assert.deepEqual(out.events, [['open'], ['close', 'Phantom no está conectado: El host no está conectado']]);
  assert.deepEqual(bridge.sent, []);
  const legacy = createWorkspaceSource({ harness: { onUpdate: () => () => {}, snapshot: async () => null }, limits: {}, workspace: {} });
  const old = sink(); legacy.ask('hola', undefined, old.reply);
  assert.match(old.events[1][1], /no está conectado en esta versión/);
  assert.equal(legacy.desk, undefined);
});

test('el pedido viaja con el estado de la mesa y la respuesta real llega como pasos y órdenes ejecutadas', async () => {
  const bridge = fakeBridge(idle), desk = createCoordinatorDesk(bridge), mesa = fakeMesa(), out = sink();
  desk.attach(mesa.port); await tick();
  desk.ask('Abre una sesión para el login y detén la otra', out.reply);
  await tick(); await tick();
  const sent = bridge.sent[0], turn = turnOf(sent);
  assert.match(sent, /^<mesa-estado turno="[^"]+">\n\{"proyecto":\{"id":"p","name":"Proyecto","branch":"main"\},"sesiones":\[\{"id":"s1","title":"Login"/);
  assert.match(sent, /"proyectos":\[\{"id":"p2","name":"Otro"\}\]/);
  assert.ok(sent.endsWith('</mesa-estado>\n\nAbre una sesión para el login y detén la otra'));
  assert.deepEqual(out.events, [['open']], 'nada se cierra antes de que el host tenga la respuesta');

  const streaming = { id: 'a1', role: 'assistant', status: 'streaming', parts: [{ type: 'tool', id: 't1', name: 'mcp__phantom__context', detail: 'login', status: 'running' }] };
  bridge.push({ phase: 'running', chat: { provider: 'claude', running: true, queue: [], messages: [user('u1', sent), streaming] } });
  assert.deepEqual(out.events.slice(1), [['step', 0, 'mcp__phantom__context · login', null]]);
  const done = { ...streaming, status: 'done', parts: [{ ...streaming.parts[0], status: 'done' }, { type: 'text', text: `Abro la sesión y te pido permiso para detener Login.\n\n${orders([{ do: 'session.new', title: 'Arreglar login' }, { do: 'session.stop', id: 's1' }, { do: 'shell.run', id: 'x' }])}` }] };
  bridge.push({ phase: 'idle', chat: { provider: 'claude', running: false, queue: [], messages: [user('u1', sent), done] } });
  assert.deepEqual(out.events.slice(2), [
    ['settle', 0, 'done'],
    ['step', 1, 'Arreglar login', 'session.new'], ['settle', 1, 'done'],
    ['step', 2, 'Login', 'session.stop'], ['settle', 2, 'approval'],
    ['close', 'Abro la sesión y te pido permiso para detener Login.\n\nNo ejecuté parte de lo pedido: Orden desconocida: shell.run.'],
  ]);
  assert.deepEqual(mesa.calls, [], 'la fuente no ejecuta: entrega la acción a la mesa');
  await out.steps[1].run(); assert.deepEqual(mesa.calls, [['newSession', 'Arreglar login']]);
  assert.equal(out.steps[2].confirm, true, 'detener espera la aprobación de la isla');
  await out.steps[2].run(); assert.deepEqual(mesa.calls.at(-1), ['stopSession', 's1']);
  bridge.push({ phase: 'idle' });
  assert.equal(out.events.filter(([kind]) => kind === 'close').length, 1, 'una foto posterior no repite la respuesta');
  assert.equal(turn.length > 0, true);
});

test('en cola o compactando espera; si el hilo se reinicia sin el pedido, lo dice', async () => {
  const bridge = fakeBridge(idle), desk = createCoordinatorDesk(bridge), mesa = fakeMesa();
  desk.attach(mesa.port); await tick();
  const queued = sink(); desk.ask('uno', queued.reply); await tick(); await tick();
  const sent = bridge.sent[0];
  bridge.push({ phase: 'running', chat: { provider: 'claude', running: true, messages: [user('u0', 'otro'), { id: 'a0', role: 'assistant', status: 'streaming', parts: [] }], queue: [{ id: 'q', text: sent }] } });
  bridge.push({ phase: 'compacting', chat: { provider: 'claude', running: false, messages: [], queue: [] } });
  assert.deepEqual(queued.events, [['open']]);
  bridge.push({ phase: 'idle', compactions: 1, chat: { provider: 'claude', running: false, queue: [], messages: [user('u1', sent), { id: 'a1', role: 'assistant', status: 'done', parts: [{ type: 'text', text: 'Sigo.' }] }] } });
  assert.deepEqual(queued.events.at(-1), ['close', 'Sigo.\n\nEl hilo llegó al límite de contexto: guardé lo importante en la memoria de Phantom y seguí con un resumen.']);

  const lost = sink(); desk.ask('dos', lost.reply); await tick(); await tick();
  bridge.push({ phase: 'idle', chat: { provider: 'claude', running: false, messages: [], queue: [] } });
  assert.match(lost.events.at(-1)[1], /se reinició antes de que Phantom respondiera/);

  const gone = sink(); desk.ask('tres', gone.reply); await tick(); await tick();
  bridge.push({ phase: 'off', message: 'Host desconectado', chat: null });
  assert.equal(gone.events.at(-1)[1], 'Phantom se desconectó antes de responder: Host desconectado.');
});

test('una respuesta que termina antes de confirmarse el envío no se pierde aunque el hilo se reinicie enseguida', async () => {
  const bridge = fakeBridge(idle), desk = createCoordinatorDesk(bridge), mesa = fakeMesa(), out = sink();
  desk.attach(mesa.port); await tick();
  let release;
  bridge.coordinator.send = text => new Promise(resolve => { bridge.sent.push(text); release = resolve; });
  desk.ask('rápido', out.reply); await tick();
  const sent = bridge.sent[0];
  bridge.push({ phase: 'idle', chat: { provider: 'claude', running: false, queue: [], messages: [user('u', sent), { id: 'a', role: 'assistant', status: 'done', parts: [{ type: 'text', text: 'Ya está.' }] }] } });
  bridge.push({ phase: 'compacting', chat: { provider: 'claude', running: false, queue: [], messages: [] } });
  release(); await tick(); await tick();
  assert.deepEqual(out.events, [['open'], ['close', 'Ya está.']]);
});

test('un envío rechazado, una respuesta con error y una herramienta fallida se muestran como son', async () => {
  const bridge = fakeBridge(idle), desk = createCoordinatorDesk(bridge), mesa = fakeMesa();
  desk.attach(mesa.port); await tick();
  bridge.failSend = 'El host rechazó la operación';
  const rejected = sink(); desk.ask('uno', rejected.reply); await tick(); await tick();
  assert.deepEqual(rejected.events.at(-1), ['close', 'No pude enviar el pedido a Phantom: El host rechazó la operación']);
  bridge.failSend = undefined;
  const failed = sink(); desk.ask('dos', failed.reply); await tick(); await tick();
  bridge.push({ phase: 'idle', chat: { provider: 'claude', running: false, queue: [], messages: [user('u', bridge.sent[0]), { id: 'a', role: 'assistant', status: 'error', parts: [{ type: 'tool', id: 't', name: 'Bash', detail: 'ls', status: 'error' }] }] } });
  assert.deepEqual(failed.events.slice(1), [['step', 0, 'Bash · ls', null], ['settle', 0, 'error'], ['close', 'La respuesta terminó con error.']]);
});

test('el permiso y la pregunta del propio Phantom se contestan por su conversación', async () => {
  const waiting = part => ({ phase: 'running', chat: { provider: 'claude', running: true, queue: [], messages: [user('u', 'x'), { id: 'a', role: 'assistant', status: 'streaming', parts: [part] }] } });
  const permission = waiting({ type: 'permission', id: 'r1', tool: 'Bash', detail: 'git push', status: 'pending', danger: true });
  assert.deepEqual(coordinatorPending({ ...permission }), { type: 'permission', id: 'r1', ask: 'Bash: git push', danger: true });
  assert.equal(coordinatorPending({ phase: 'idle', chat: { ...permission.chat, running: false } }), undefined);
  const bridge = fakeBridge(waiting({ type: 'question', id: 'q1', status: 'pending', questions: [{ question: '¿Qué rama?' }] })), desk = createCoordinatorDesk(bridge), mesa = fakeMesa(), out = sink();
  desk.attach(mesa.port); await tick();
  desk.ask('main', out.reply); await tick();
  assert.deepEqual(bridge.questions, [['q1', { '¿Qué rama?': 'main' }]]);
  assert.deepEqual(bridge.sent, []);
  await desk.answerPermission('r1', 'deny'); await desk.openProject('p2');
  assert.deepEqual([bridge.permissions, bridge.opened], [[['r1', 'deny']], ['p2']]);
});
