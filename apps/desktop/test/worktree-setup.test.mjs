import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { WorktreeSetupController, toSetupDocuments, registerWorktreeSetupIpc } = await loadModule('../src/main/worktree-setup.ts');
const { setupTail, setupReason } = await loadModule('../src/shared/worktree-setup.ts');
const { createSetupSource } = await loadModule('../src/renderer/data/worktree-setup.ts');

const chat = { chat: { provider: 'claude' } };
const tree = id => ({ path: `/datos/worktrees/p1/${id}`, branch: `phantom/terminal-${id}` });
const HOST_ERROR = 'No se pudieron preparar dependencias en /datos/worktrees/p1/s1: npm ci terminó con 1\nnpm error lock desincronizado\nCorrige el problema y vuelve a crear la sesión en esta misma terminal; se conserva su worktree.';

test('la salida de la instalación se lee sin colores y el motivo sin las instrucciones del host', () => {
  assert.equal(setupTail('\u001b[32madded 3 packages\u001b[0m\r\n\r\nnpm warn uno\nfin  \n'), 'added 3 packages\nnpm warn uno\nfin');
  assert.equal(setupTail('a\nb\nc\nd', 2), 'c\nd');
  assert.equal(setupTail(''), '');
  assert.equal(setupReason(HOST_ERROR), 'npm ci terminó con 1');
  assert.equal(setupReason('Preparación cancelada al terminar terminal'), 'Preparación cancelada al terminar terminal');
  assert.equal(setupReason(''), 'El host no dio el motivo');
});

test('solo llevan documento los nodos que preparan su copia o fallaron', () => {
  const nodes = [
    { id: 'listo', type: 'terminal', data: { ...chat, sessionId: 'a', launchState: 'ready', worktree: tree('listo') } },
    { id: 'creando', type: 'terminal', data: { ...chat, launchState: 'creating' } },
    { id: 'sin-copia', type: 'terminal', data: { ...chat, launchState: 'failed', launchError: 'git worktree add falló' } },
    { id: 'sin-pty', type: 'terminal', data: { ...chat, launchState: 'failed', launchError: 'Shell must be an absolute executable path', worktree: tree('sin-pty') } },
    { id: 'terminal-rota', type: 'terminal', data: { launchState: 'failed', launchError: 'no arrancó' } },
    { id: 'instalando', type: 'terminal', data: { sessionId: 'b', launchState: 'ready' } },
    { id: 'fallo', type: 'terminal', data: { ...chat, sessionId: 'c', launchState: 'ready' } },
    { id: 'cancelada', type: 'terminal', data: { sessionId: 'e', launchState: 'ready' } },
    { id: 'sin-node', type: 'terminal', data: { ...chat, sessionId: 'f', launchState: 'ready' } },
    { id: 'nota', type: 'note', data: { launchState: 'failed' } },
  ];
  const sessions = [
    { id: 'a', nodeId: 'listo', status: 'running', setup: { status: 'ready', output: '', error: '' } },
    { id: 'viejo', nodeId: 'instalando', status: 'exited', setup: { status: 'failed', error: 'de la sesión anterior' } },
    { id: 'b', nodeId: 'instalando', status: 'running', setup: { status: 'installing', output: 'npm warn uno\nadded 3 packages\n' } },
    { id: 'c', nodeId: 'fallo', status: 'running', setup: { status: 'failed', error: HOST_ERROR } },
    { id: 'e', nodeId: 'cancelada', status: 'lost', setup: { status: 'cancelled', error: 'El host se reinició durante la preparación. Inicia una nueva sesión para reintentar.' } },
    { id: 'f', nodeId: 'sin-node', status: 'running', setup: { status: 'skipped', reason: 'non-node' } },
  ];
  assert.deepEqual(toSetupDocuments(nodes, sessions), [
    { id: 'creando', state: 'preparing', stage: 'worktree' },
    { id: 'sin-copia', state: 'failed', stage: 'worktree', error: 'git worktree add falló' },
    { id: 'sin-pty', state: 'failed', stage: 'install', error: 'Shell must be an absolute executable path' },
    { id: 'instalando', state: 'installing', stage: 'install', output: 'npm warn uno\nadded 3 packages' },
    { id: 'fallo', state: 'failed', stage: 'install', error: 'npm ci terminó con 1' },
    { id: 'cancelada', state: 'failed', stage: 'install', error: 'El host se reinició durante la preparación. Inicia una nueva sesión para reintentar.' },
  ]);
});

/** Host mínimo: nodos, sesiones PTY con `setup` y las dos puertas de reintento. */
function boot() {
  const host = { calls: [], nodes: [], sessions: [], fail: '' };
  host.request = async (method, payload = {}) => {
    host.calls.push([method, payload]);
    if (host.fail) throw new Error(host.fail);
    if (method === 'state.get') return structuredClone({ workspaces: [{ id: 'p1', nodes: host.nodes }] });
    if (method === 'terminal.list') return structuredClone(host.sessions);
    if (method === 'terminal.setup.retry') { host.sessions.find(item => item.id === payload.sessionId).setup = { status: 'queued', output: '' }; return {}; }
    if (method === 'terminal.create') {
      const node = host.nodes.find(item => item.id === payload.nodeId), session = { id: `pty-${host.sessions.length + 1}`, nodeId: node.id, status: 'running', worktree: tree(node.id), setup: { status: 'queued', output: '' } };
      host.sessions.push(session); node.data = { ...node.data, sessionId: session.id, launchState: 'ready', launchError: '', worktree: session.worktree };
      return { session, node };
    }
    throw new Error(`RPC inesperado ${method}`);
  };
  const published = [];
  const controller = new WorktreeSetupController(host, snapshot => published.push(snapshot), 1);
  const calls = method => host.calls.filter(call => call[0] === method).map(call => call[1]);
  return { host, controller, published, calls, setups: () => controller.snapshot().setups };
}

test('sin nodos de terminal no se pide terminal.list; la instalación se sigue por evento hasta que termina', async () => {
  const { host, controller, calls, setups, published } = boot();
  controller.connection(true); controller.setProject({ id: 'p1' });
  await until(() => calls('state.get').length === 1);
  assert.equal(calls('terminal.list').length, 0);
  host.nodes.push({ id: 's1', type: 'terminal', data: { ...chat, sessionId: 'pty1', launchState: 'ready', worktree: tree('s1') } });
  host.sessions.push({ id: 'pty1', nodeId: 's1', status: 'running', worktree: tree('s1'), setup: { status: 'queued', output: '' } });
  // De una sesión PTY que aún no se conoce: se relee.
  controller.event({ type: 'terminal.setup', workspaceId: 'p1', sessionId: 'pty1', setup: { status: 'queued', output: '' } });
  await until(() => setups().length === 1);
  assert.deepEqual(setups(), [{ id: 's1', state: 'installing', stage: 'install' }]);
  const reads = calls('state.get').length;
  controller.event({ type: 'terminal.setup', workspaceId: 'p1', sessionId: 'pty1', setup: { status: 'installing', output: 'added 1 package\n' } });
  assert.deepEqual(setups(), [{ id: 's1', state: 'installing', stage: 'install', output: 'added 1 package' }]);
  const revision = published.at(-1).revision;
  controller.event({ type: 'terminal.setup', workspaceId: 'p1', sessionId: 'pty1', setup: { status: 'installing', output: 'added 1 package\n' } });
  assert.equal(published.at(-1).revision, revision, 'lo que no cambia no se publica');
  controller.event({ type: 'terminal.setup', workspaceId: 'otro', sessionId: 'pty1', setup: { status: 'failed', error: 'ajeno' } });
  assert.equal(setups()[0].state, 'installing', 'un evento de otro proyecto no cuenta');
  controller.event({ type: 'terminal.setup', workspaceId: 'p1', sessionId: 'pty1', setup: { status: 'ready', output: '', error: '' } });
  assert.deepEqual(setups(), [], 'con la copia lista la banda desaparece');
  assert.equal(calls('state.get').length, reads, 'los eventos de una sesión conocida no releen el proyecto');
});

test('reintentar: con el PTY en marcha repite la instalación; sin él, vuelve a abrir la terminal del nodo', async () => {
  const { host, controller, calls, setups } = boot();
  host.nodes.push(
    { id: 's1', type: 'terminal', data: { ...chat, sessionId: 'pty1', launchState: 'ready', worktree: tree('s1') } },
    { id: 's2', type: 'terminal', data: { ...chat, sessionId: 'pty2', launchState: 'ready', worktree: tree('s2') } },
    { id: 's3', type: 'terminal', data: { ...chat, launchState: 'failed', launchError: 'git worktree add falló' } },
    { id: 's4', type: 'terminal', data: { ...chat, sessionId: 'pty4', launchState: 'ready', worktree: tree('s4') } },
  );
  host.sessions.push(
    { id: 'pty1', nodeId: 's1', status: 'running', worktree: tree('s1'), setup: { status: 'failed', error: HOST_ERROR } },
    { id: 'pty2', nodeId: 's2', status: 'lost', worktree: tree('s2'), setup: { status: 'cancelled', error: 'El host se reinició durante la preparación.' } },
    { id: 'pty4', nodeId: 's4', status: 'running', worktree: tree('s4'), setup: { status: 'ready' } },
  );
  await assert.rejects(controller.retry('s1'), /host conectado/);
  controller.connection(true); controller.setProject({ id: 'p1' });
  await until(() => setups().length === 3);
  await controller.retry('s1');
  assert.deepEqual(calls('terminal.setup.retry'), [{ sessionId: 'pty1' }]);
  assert.equal(setups().find(item => item.id === 's1').state, 'installing', 'tras reintentar se relee: la banda vuelve a «instalando»');
  await controller.retry('s2');
  await controller.retry('s3');
  assert.deepEqual(calls('terminal.create'), [{ workspaceId: 'p1', nodeId: 's2', cols: 80, rows: 24 }, { workspaceId: 'p1', nodeId: 's3', cols: 80, rows: 24 }]);
  assert.deepEqual(setups().map(item => [item.id, item.state]), [['s1', 'installing'], ['s2', 'installing'], ['s3', 'installing']]);
  await assert.rejects(controller.retry('s4'), /no tiene una preparación fallida/);
  await assert.rejects(controller.retry('fantasma'), /no tiene una preparación fallida/);
  assert.equal(calls('terminal.create').length, 2, 'un nodo en orden no relanza nada');
});

test('al cambiar de proyecto lo anterior deja de valer, y una lectura fallida conserva lo que se sabía', async () => {
  const { host, controller, setups, calls } = boot();
  host.nodes.push({ id: 's1', type: 'terminal', data: { ...chat, launchState: 'failed', launchError: 'sin git' } });
  controller.connection(true); controller.setProject({ id: 'p1' });
  await until(() => setups().length === 1);
  host.fail = 'socket cerrado';
  const reads = calls('state.get').length;
  controller.event({ type: 'state.changed', workspaceId: 'p1' });
  await until(() => calls('state.get').length > reads);
  assert.equal(setups().length, 1);
  controller.setProject({ id: 'p2' });
  assert.deepEqual(controller.snapshot().setups, []);
  assert.equal(controller.snapshot().projectId, 'p2');
  controller.close();
});

test('el IPC valida el remitente y el id antes de pedir nada', async () => {
  const handlers = new Map(), { controller } = boot();
  registerWorktreeSetupIpc({
    ipc: { handle: (channel, run) => handlers.set(channel, run) },
    requireSender(event) { if (!event.own) throw new Error('Remitente IPC ajeno'); },
    identifier(id) { if (typeof id !== 'string' || !/^[\w:-]{1,200}$/.test(id)) throw new Error('Identificador inválido'); return id; },
    controller: () => controller,
  });
  assert.throws(() => handlers.get('setup:snapshot')({ own: false }), /ajeno/);
  assert.equal(handlers.get('setup:snapshot')({ own: true }).revision, 0);
  assert.throws(() => handlers.get('setup:retry')({ own: true }, '../otro'), /Identificador inválido/);
  await assert.rejects(handlers.get('setup:retry')({ own: true }, 's1'), /host conectado/);
});

test('la fuente del renderer se suscribe solo mientras alguien mira y descarta fotos viejas', async () => {
  assert.equal(createSetupSource(undefined), undefined, 'sin puente no se simula nada');
  let listener, offs = 0;
  const bridge = {
    snapshot: async () => ({ revision: 2, projectId: 'p1', setups: [{ id: 's1', state: 'installing', stage: 'install' }] }),
    onUpdate(next) { listener = next; return () => { offs += 1; listener = undefined; }; },
    retry: async id => { throw new Error(`Error invoking remote method 'setup:retry': Error: ${id} no tiene una preparación fallida`); },
  };
  const source = createSetupSource(bridge);
  let changes = 0;
  const leave = source.subscribe(() => { changes += 1; });
  await until(() => changes === 1);
  assert.deepEqual(source.documents(), [{ id: 's1', state: 'installing', stage: 'install' }]);
  listener({ revision: 1, projectId: 'p1', setups: [] });
  assert.equal(source.documents().length, 1, 'una foto anterior no pisa a la vigente');
  listener({ revision: 3, projectId: 'p1', setups: [] });
  assert.deepEqual(source.documents(), []);
  await assert.rejects(source.retry('s1'), error => error.message === 's1 no tiene una preparación fallida');
  leave();
  assert.equal(offs, 1);
});
