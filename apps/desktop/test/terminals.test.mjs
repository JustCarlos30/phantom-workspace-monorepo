import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { TerminalController, toTerminalDocument, isTerminalNode, terminalSizeSchema, terminalChangeSchema } = await loadModule('../src/main/terminals.ts');
const { toTerminalSession, withTerminals } = await loadModule('../src/renderer/data/terminal.ts');
const { sessionState } = await loadModule('../../../packages/ui/src/patterns/session/model.ts');

const project = { id: 'p1', name: 'Proyecto', path: '/repos/proyecto', branch: 'main' };

/** Host mínimo con la semántica real de `terminal.*`: nodos con `data`, sesiones por nodo y `node.update` que sustituye `data`. */
function fakeHost() {
  const host = { calls: [], nodes: [], sessions: [], seq: 0, failCreate: '' };
  host.request = async (method, payload = {}) => {
    host.calls.push([method, payload]);
    if (method === 'state.get') return structuredClone({ workspaces: [{ id: 'p1', nodes: host.nodes }, { id: 'p2', nodes: [{ id: 'ajena', title: 'Ajena', type: 'terminal', data: {} }] }] });
    if (method === 'terminal.list') return structuredClone(host.sessions.filter(session => session.workspaceId === payload.workspaceId));
    if (method === 'node.create') { const node = { id: `n${++host.seq}`, title: payload.title, type: payload.type, x: payload.x ?? 0, y: payload.y ?? 0, width: payload.width ?? 640, height: payload.height ?? 640, data: payload.data ?? {} }; host.nodes.push(node); return structuredClone(node); }
    if (method === 'terminal.create') {
      const node = host.nodes.find(item => item.id === payload.nodeId);
      if (host.failCreate) { node.data = { ...node.data, launchState: 'failed', launchError: host.failCreate }; throw new Error(host.failCreate); }
      const session = { id: `s${++host.seq}`, workspaceId: payload.workspaceId, nodeId: node.id, status: 'running', exitCode: null, cwd: `/datos/worktrees/p1/${node.id}`, worktree: { path: `/datos/worktrees/p1/${node.id}`, branch: `phantom/terminal-${node.id}` }, worktreeReason: null, cols: payload.cols, rows: payload.rows, screenState: 'working', screenReason: null, permission: null };
      host.sessions.push(session); node.data = { ...node.data, sessionId: session.id, launchState: 'ready', worktree: session.worktree, cwd: session.cwd };
      return structuredClone({ session, node });
    }
    if (method === 'terminal.attach') { const session = host.sessions.find(item => item.id === payload.sessionId); if (!session) throw new Error('Sesión no encontrada'); return structuredClone({ session, data: 'pantalla', seq: 7, truncated: false }); }
    if (method === 'terminal.tail') return { lines: ['uno', 'dos', 'tres'] };
    if (method === 'node.update') { const node = host.nodes.find(item => item.id === payload.id); node.data = payload.patch.data; return structuredClone(node); }
    if (method === 'terminal.close') { host.nodes = host.nodes.filter(item => item.id !== payload.nodeId); host.sessions = host.sessions.filter(item => item.nodeId !== payload.nodeId); return { ok: true }; }
    if (method.startsWith('terminal.')) return { ok: true };
    throw new Error(`RPC inesperado ${method}`);
  };
  return host;
}
function boot() {
  const host = fakeHost(), published = [], stream = [];
  const controller = new TerminalController(host, snapshot => published.push(snapshot), event => stream.push(event), 1);
  controller.connection(true); controller.setProject(project);
  return { host, controller, published, stream, calls: method => host.calls.filter(call => call[0] === method).map(call => call[1]) };
}

test('un nodo terminal con proveedor de chat es una conversación, no un PTY', () => {
  assert.equal(isTerminalNode({ id: 'a', title: '', type: 'terminal', data: {} }), true);
  assert.equal(isTerminalNode({ id: 'a', title: '', type: 'terminal', data: { chat: { provider: 'claude' } } }), false);
  assert.equal(isTerminalNode({ id: 'a', title: '', type: 'note', data: {} }), false);
});

test('el documento dice la verdad del proceso: creando, en marcha, perdido, fallido o sin sesión', () => {
  const node = (data = {}) => ({ id: 'n1', title: 'Terminal 1', type: 'terminal', data });
  const session = (fields = {}) => ({ id: 's1', nodeId: 'n1', status: 'running', cwd: '/w', worktree: { branch: 'phantom/terminal-n1' }, cols: 100, rows: 30, screenState: 'awaiting_approval', screenReason: 'trust', permission: null, ...fields });
  assert.equal(toTerminalDocument(node(), []).process, 'none');
  assert.equal(toTerminalDocument(node({ launchState: 'creating' }), []).process, 'creating');
  assert.deepEqual((({ process, launchError }) => ({ process, launchError }))(toTerminalDocument(node({ launchState: 'failed', launchError: 'No hay shell' }), [])), { process: 'failed', launchError: 'No hay shell' });
  const running = toTerminalDocument(node({ sessionId: 's1', fontSize: 99 }), [session()]);
  assert.deepEqual([running.process, running.branch, running.ownWorktree, running.cols, running.rows, running.screen, running.screenReason, running.fontSize], ['running', 'phantom/terminal-n1', true, 100, 30, 'awaiting_approval', 'trust', 24]);
  // Tras reiniciar el host la sesión queda `lost`: su última pantalla ya no pide nada.
  const lost = toTerminalDocument(node({ sessionId: 's1' }), [session({ status: 'lost', permission: { id: 'r1', held: true } })]);
  assert.deepEqual([lost.process, lost.screen, lost.screenReason, lost.permission, lost.sessionId], ['lost', null, null, null, 's1']);
  // El nodo apunta a la sesión vigente aunque queden otras antiguas.
  assert.equal(toTerminalDocument(node({ sessionId: 's2' }), [session({ status: 'lost' }), session({ id: 's2' })]).sessionId, 's2');
  // Sin repositorio: carpeta del proyecto y el motivo del host.
  const plain = toTerminalDocument(node({ sessionId: 's1' }), [session({ worktree: null, worktreeReason: 'Carpeta sin repositorio Git' })]);
  assert.deepEqual([plain.branch, plain.ownWorktree, plain.worktreeReason], [null, false, 'Carpeta sin repositorio Git']);
});

test('sin terminales no se pide terminal.list; crear una lanza el PTY en el nodo nuevo', async () => {
  const { controller, calls } = boot();
  await until(() => calls('state.get').length > 0);
  assert.equal(calls('terminal.list').length, 0);
  const doc = await controller.create({ cols: 90, rows: 28 });
  assert.deepEqual(calls('node.create'), [{ workspaceId: 'p1', type: 'terminal', title: 'Terminal 1' }]);
  assert.deepEqual(calls('terminal.create'), [{ workspaceId: 'p1', nodeId: doc.id, cols: 90, rows: 28 }]);
  assert.deepEqual([doc.process, doc.branch, doc.cols, doc.rows], ['running', `phantom/terminal-${doc.id}`, 90, 28]);
  assert.deepEqual(controller.snapshot().terminals.map(item => item.id), [doc.id], 'la terminal de otro proyecto no entra');
  // Con el hueco que eligió la mesa, el nodo nace ahí (en enteros) y en su espacio.
  await controller.create(undefined, { x: 10.4, y: -20.6, width: 680, height: 520, spaceId: 'sp1' });
  assert.deepEqual(calls('node.create').at(-1), { workspaceId: 'p1', type: 'terminal', title: 'Terminal 2', x: 10, y: -21, width: 680, height: 520, data: { spaceId: 'sp1' } });
  await controller.create(undefined, { x: 0, y: 0, width: 680, height: 520 });
  assert.equal('data' in calls('node.create').at(-1), false, 'en el espacio principal no viaja `data`');
  // Cada terminal trae su caja: la mesa la coloca sin esperar a la foto del layout del proyecto.
  assert.deepEqual(controller.snapshot().terminals.map(item => item.place), [{ x: 0, y: 0, width: 640, height: 640 }, { x: 10, y: -21, width: 680, height: 520, spaceId: 'sp1' }, { x: 0, y: 0, width: 680, height: 520 }]);
  assert.equal(toTerminalDocument({ id: 'sin-caja', title: '', type: 'terminal', data: {} }, []).place, null);
});

test('si el arranque falla, el nodo queda con el motivo del host', async () => {
  const { controller, host } = boot();
  host.failCreate = 'No se pudo iniciar la shell';
  await assert.rejects(controller.create(), /No se pudo iniciar la shell/);
  const [doc] = controller.snapshot().terminals;
  assert.deepEqual([doc.process, doc.launchError, doc.sessionId], ['failed', 'No se pudo iniciar la shell', null]);
});

test('la salida solo cruza al renderer con la vista montada', async () => {
  const { controller, stream } = boot();
  const doc = await controller.create();
  const output = seq => controller.event({ type: 'terminal.output', workspaceId: 'p1', sessionId: doc.sessionId, data: `x${seq}`, seq });
  stream.length = 0; output(1);
  assert.deepEqual(stream, [], 'sin vista no hay reenvío');
  const attachment = await controller.attach(doc.id);
  assert.deepEqual(attachment, { sessionId: doc.sessionId, data: 'pantalla', seq: 7, cols: 80, rows: 24, process: 'running', truncated: false });
  output(8); controller.event({ type: 'terminal.resync', workspaceId: 'p1', sessionId: doc.sessionId, seq: 12 });
  assert.deepEqual(stream, [{ type: 'output', nodeId: doc.id, sessionId: doc.sessionId, seq: 8, data: 'x8' }, { type: 'resync', nodeId: doc.id, sessionId: doc.sessionId, seq: 12 }]);
  controller.detach(doc.id); stream.length = 0; output(9);
  assert.deepEqual(stream, []);
});

test('el renderer nombra el nodo; la sesión y el troceo los pone el main', async () => {
  const { controller, calls } = boot();
  const doc = await controller.create();
  await controller.write(doc.id, 'a'.repeat(40_000));
  assert.deepEqual(calls('terminal.write').map(call => [call.sessionId, call.data.length]), [[doc.sessionId, 16_384], [doc.sessionId, 16_384], [doc.sessionId, 7_232]]);
  await controller.resize(doc.id, { cols: 120, rows: 40 });
  assert.deepEqual(calls('terminal.resize'), [{ sessionId: doc.sessionId, cols: 120, rows: 40 }]);
  assert.deepEqual([controller.snapshot().terminals[0].cols, controller.snapshot().terminals[0].rows], [120, 40]);
  assert.deepEqual(await controller.tail(doc.id, 2), ['dos', 'tres']);
  await assert.rejects(controller.write('ajena', 'x'), /no pertenece al proyecto abierto/);
  assert.equal(terminalSizeSchema.safeParse({ cols: 1, rows: 24 }).success, false);
  assert.equal(terminalSizeSchema.safeParse({ cols: 80, rows: 24, extra: 1 }).success, false);
  assert.equal(terminalChangeSchema.safeParse({ title: 'x' }).success, false);
});

test('el estado de pantalla llega por evento y decide qué se puede contestar', async () => {
  const { controller, calls } = boot();
  const doc = await controller.create();
  await assert.rejects(controller.answerScreen(doc.id, true), /ya no está pidiendo/);
  await assert.rejects(controller.trust(doc.id), /no está pidiendo confiar/);
  controller.event({ type: 'session.changed', workspaceId: 'p1', sessionId: doc.sessionId, screenState: 'awaiting_approval', screenReason: 'trust', permission: null });
  assert.deepEqual([controller.snapshot().terminals[0].screen, controller.snapshot().terminals[0].screenReason], ['awaiting_approval', 'trust']);
  await controller.answerScreen(doc.id, true);
  assert.deepEqual(calls('terminal.trust'), [{ sessionId: doc.sessionId }]);
  // Un permiso del TUI que el host no retiene: «1» acepta y Esc rechaza.
  controller.event({ type: 'session.changed', workspaceId: 'p1', sessionId: doc.sessionId, screenState: 'awaiting_approval', screenReason: 'permission', permission: { id: 'r1', tool: 'Bash', detail: 'npm test', held: false, count: 1 } });
  await controller.answerScreen(doc.id, true); await controller.answerScreen(doc.id, false);
  assert.deepEqual(calls('terminal.write').map(call => call.data), ['1', '\x1b']);
  await controller.answerPermission(doc.id, 'r1', 'always');
  assert.deepEqual(calls('terminal.permission.answer'), [{ sessionId: doc.sessionId, requestId: 'r1', decision: 'always' }]);
  // De otro proyecto: no toca esta foto.
  controller.event({ type: 'session.changed', workspaceId: 'p2', sessionId: doc.sessionId, screenState: 'working', screenReason: null, permission: null });
  assert.equal(controller.snapshot().terminals[0].screen, 'awaiting_approval');
});

test('al salir el proceso deja de pedir, no admite teclas y se puede relanzar en el mismo nodo', async () => {
  const { controller, host, stream, calls } = boot();
  const doc = await controller.create();
  await controller.attach(doc.id); stream.length = 0;
  await assert.rejects(controller.restart(doc.id), /ya tiene un proceso/);
  host.sessions[0].status = 'exited'; host.sessions[0].exitCode = 3;
  controller.event({ type: 'terminal.exit', workspaceId: 'p1', sessionId: doc.sessionId, exitCode: 3 });
  assert.deepEqual(stream, [{ type: 'exit', nodeId: doc.id, sessionId: doc.sessionId, exitCode: 3 }]);
  assert.deepEqual([controller.snapshot().terminals[0].process, controller.snapshot().terminals[0].exitCode], ['exited', 3]);
  await assert.rejects(controller.write(doc.id, 'x'), /no está en ejecución/);
  const again = await controller.restart(doc.id, { cols: 100, rows: 30 });
  assert.notEqual(again.sessionId, doc.sessionId);
  assert.deepEqual(calls('terminal.create').at(-1), { workspaceId: 'p1', nodeId: doc.id, cols: 100, rows: 30 });
  assert.equal(again.process, 'running');
});

test('tras caer y volver el host, la foto se relee y las sesiones perdidas se dicen', async () => {
  const { controller, host, stream, published } = boot();
  const doc = await controller.create();
  controller.connection(false, 'Host sin conexión');
  assert.deepEqual(stream.at(-1), { type: 'connection', connected: false, message: 'Host sin conexión' });
  assert.equal(controller.snapshot().status.state, 'off');
  await assert.rejects(controller.write(doc.id, 'x'), /host conectado/);
  host.sessions[0].status = 'lost';
  controller.connection(true);
  await until(() => controller.snapshot().terminals[0]?.process === 'lost');
  assert.equal(controller.snapshot().status.state, 'connected');
  assert.ok(published.every((snapshot, index) => index === 0 || snapshot.revision > published[index - 1].revision), 'las revisiones solo crecen');
});

test('configurar parte del data vigente del host; cerrar la vista corta la salida', async () => {
  const { controller, host, stream, calls } = boot();
  const doc = await controller.create();
  await controller.attach(doc.id);
  host.nodes[0].data.agent = { provider: 'claude' };
  await controller.configure(doc.id, { fontSize: 400, viewClosed: true });
  const sent = calls('node.update')[0];
  assert.deepEqual([sent.workspaceId, sent.id, sent.patch.data.fontSize, sent.patch.data.viewClosed, sent.patch.data.sessionId, sent.patch.data.agent], ['p1', doc.id, 24, true, doc.sessionId, { provider: 'claude' }]);
  assert.deepEqual([controller.snapshot().terminals[0].fontSize, controller.snapshot().terminals[0].viewClosed], [24, true]);
  stream.length = 0; controller.event({ type: 'terminal.output', workspaceId: 'p1', sessionId: doc.sessionId, data: 'x', seq: 8 });
  assert.deepEqual(stream, []);
  await controller.remove(doc.id);
  assert.deepEqual(calls('terminal.close'), [{ workspaceId: 'p1', nodeId: doc.id }]);
  assert.deepEqual(controller.snapshot().terminals, []);
});

test('al cambiar de proyecto ninguna vista sigue suscrita', async () => {
  const { controller, stream } = boot();
  const doc = await controller.create();
  await controller.attach(doc.id);
  controller.setProject({ id: 'p2' }); stream.length = 0;
  controller.event({ type: 'terminal.output', workspaceId: 'p1', sessionId: doc.sessionId, data: 'x', seq: 8 });
  assert.deepEqual(stream, []);
  assert.deepEqual([controller.snapshot().projectId, controller.snapshot().terminals], ['p2', []]);
});

/* ---------- En la mesa: la terminal es una sesión ---------- */

const doc = (fields = {}) => ({ id: 'n1', title: 'Terminal 1', sessionId: 's1', process: 'running', screen: 'working', screenReason: null, permission: null, cwd: '/w', branch: 'phantom/terminal-n1', ownWorktree: true, worktreeReason: null, cols: 80, rows: 24, fontSize: 13, viewClosed: false, place: null, ...fields });

test('la sesión de una terminal lleva su rama y el estado que la mesa sabe leer', () => {
  const session = toTerminalSession(doc(), project);
  assert.deepEqual([session.provider, session.view, session.project.branch, session.project.ownWorktree, session.terminal.process, session.terminal.size], ['terminal', 'terminal', 'phantom/terminal-n1', true, 'running', '80 × 24']);
  assert.equal(sessionState(toTerminalSession(doc({ screen: 'awaiting_approval', screenReason: 'trust' }), project)).kind, 'screen-approval');
  assert.equal(sessionState(toTerminalSession(doc({ process: 'lost', screen: null }), project)).tone, sessionState(toTerminalSession(doc({ process: 'none', sessionId: null, screen: null }), project)).tone);
  // Permiso retenido por el host: es un permiso pendiente como el de un chat, con sus tres decisiones.
  const held = toTerminalSession(doc({ screen: 'awaiting_approval', screenReason: 'permission', permission: { id: 'r1', tool: 'Bash', detail: 'rm -rf dist', held: true, count: 2 } }), project);
  assert.deepEqual(held.messages[0].parts[0], { type: 'permission', id: 'r1', tool: 'Bash', detail: 'rm -rf dist', reason: '2 permisos pendientes en esta terminal', danger: false, status: 'pending' });
  assert.equal(sessionState(held).kind, 'permission');
  assert.equal(toTerminalSession(doc(), project, true).offline, true);
});

test('la fuente añade las terminales a las sesiones y enruta sus órdenes al PTY', async () => {
  const calls = [], updates = [];
  let onUpdate;
  const bridge = {
    snapshot: async () => ({ revision: 1, status: { state: 'connected' }, projectId: 'p1', terminals: [doc({ permission: { id: 'r1', tool: 'Bash', detail: '', held: true, count: 1 } })] }),
    onUpdate: listener => { onUpdate = listener; return () => { onUpdate = undefined; }; }, onStream: () => () => {},
    write: async (...args) => { calls.push(['write', ...args]); }, stop: async id => { calls.push(['stop', id]); }, remove: async id => { calls.push(['remove', id]); },
    permission: async (...args) => { calls.push(['permission', ...args]); },
  };
  const base = {
    mode: 'host', sessions: [],
    connect(sink) { sink.workspace(project, [{ id: 'chat1', title: 'Chat', provider: 'claude', messages: [] }], { state: 'connected' }, {}); return () => {}; },
    send: async (...args) => { calls.push(['chat.send', ...args]); }, stop: async id => { calls.push(['chat.stop', id]); }, closeSession: async id => { calls.push(['chat.close', id]); },
    answerPermission: async (...args) => { calls.push(['chat.permission', ...args]); },
  };
  assert.equal(withTerminals(base, undefined), base, 'sin puente no cambia nada');
  const source = withTerminals(base, bridge);
  const leave = source.connect({ workspace: (...args) => updates.push(args) });
  await until(() => updates.at(-1)?.[1].length === 2);
  assert.deepEqual(updates.at(-1)[1].map(session => [session.id, session.provider]), [['chat1', 'claude'], ['n1', 'terminal']]);
  assert.equal(source.terminals.documents().length, 1);
  await source.send('n1', 'echo hola'); await source.send('chat1', 'hola');
  await source.stop('n1'); await source.closeSession('n1'); await source.closeSession('chat1');
  await source.answerPermission('n1', 'r1', 'allow'); await source.answerPermission('chat1', 'r9', 'deny');
  await assert.rejects(source.answerPermission('n1', 'viejo', 'allow'), /ya no está pendiente/);
  assert.deepEqual(calls, [['write', 'n1', 'echo hola\r'], ['chat.send', 'chat1', 'hola'], ['stop', 'n1'], ['remove', 'n1'], ['chat.close', 'chat1'], ['permission', 'n1', 'r1', 'allow'], ['chat.permission', 'chat1', 'r9', 'deny']]);
  // Una foto atrasada no pisa a la vigente; la de otro proyecto no pinta terminales aquí.
  onUpdate({ revision: 0, status: { state: 'connected' }, projectId: 'p1', terminals: [] });
  assert.equal(source.terminals.documents().length, 1);
  onUpdate({ revision: 2, status: { state: 'connected' }, projectId: 'p2', terminals: [doc({ id: 'otra' })] });
  assert.deepEqual(updates.at(-1)[1].map(session => session.id), ['chat1']);
  leave();
});

test('la fila de una terminal no ofrece lo que es de una conversación: renombrar, archivar ni reanudar', async () => {
  const { commandsFor } = await loadModule('../../../packages/ui/src/patterns/mesa/commands.ts');
  const ids = (session) => commandsFor('row-menu', { session }).map(command => command.id);
  assert.deepEqual(ids({ id: 't1', status: 'idle', terminal: true }), ['session.open', 'session.close']);
  assert.deepEqual(ids({ id: 's1', status: 'idle' }), ['session.open', 'session.close', 'session.resume', 'session.rename', 'session.archive']);
});
