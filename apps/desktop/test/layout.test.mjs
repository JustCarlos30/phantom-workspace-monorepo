import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';

const model = await loadModule('../src/shared/layout.ts');
const host = await loadModule('../src/main/layout.ts');
const { WorkspaceController } = await loadModule('../src/main/workspace.ts');
const { plainError } = await loadModule('../src/renderer/data/layout.ts');

const SIZE = { width: 520, height: 660 };
const at = (x, y, size = SIZE) => ({ x, y, ...size });
const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/* ---------- Cámara: un solo sistema con el host ---------- */

test('la cámara del host y la del lienzo son la misma: solo cambia el nombre del zoom y se acota a su rango', () => {
  assert.deepEqual(model.toCanvasCamera({ x: -9311, y: 506.65, zoom: 0.8 }), { x: -9311, y: 506.65, z: 0.8 });
  assert.deepEqual(model.toHostCamera({ x: -9311.004, y: 506.6484375, z: 0.79516059 }), { x: -9311, y: 506.65, zoom: 0.7952 });
  assert.equal(model.toCanvasCamera({ x: 0, y: 0, zoom: 10 }).z, 4, 'el host admite zoom 10; el lienzo, 4');
  assert.equal(model.toHostCamera({ x: 0, y: 0, z: 0.01 }).zoom, 0.1);
  const camera = { x: 120.5, y: -40.25, zoom: 1.25 };
  assert.deepEqual(model.toHostCamera(model.toCanvasCamera(camera)), camera, 'ida y vuelta sin deriva');
});

test('la cámara inicial del host no es una vista elegida: el lienzo encuadra solo', () => {
  const layout = { camera: { x: 0, y: 0, zoom: 1 }, spaces: [{ id: 'a', name: 'Dev', camera: { x: 10, y: 20, zoom: 2 } }] };
  assert.equal(model.savedCamera(layout, ''), undefined);
  assert.deepEqual(model.savedCamera(layout, 'a'), { x: 10, y: 20, z: 2 });
  assert.equal(model.savedCamera(layout, 'borrado'), undefined);
  assert.deepEqual(model.savedCamera({ ...layout, camera: { x: 5, y: 0, zoom: 1 } }, ''), { x: 5, y: 0, z: 1 });
});

/* ---------- Espacios ---------- */

test('lo que no tiene espacio, o lo tenía en uno borrado, es del principal', () => {
  const spaces = [{ id: 'a', name: 'Dev', camera: { x: 0, y: 0, zoom: 1 } }];
  assert.equal(model.spaceIdOf(undefined, spaces), '');
  assert.equal(model.spaceIdOf('a', spaces), 'a');
  assert.equal(model.spaceIdOf('borrado', spaces), '');
});

test('los cambios se traducen a patches de workspace.update que parten de la lista vigente', () => {
  const cam = { x: 1, y: 2, zoom: 1.5 };
  const view = { camera: { x: 0, y: 0, zoom: 1 }, spaces: [{ id: 'a', name: 'Dev', camera: { x: 0, y: 0, zoom: 1 } }, { id: 'b', name: 'Docs', camera: { x: 9, y: 9, zoom: 1 } }] };
  const id = () => 'nuevo';
  assert.deepEqual(model.layoutPatch(view, { type: 'camera', spaceId: '', camera: cam }, id).patch, { camera: cam });
  assert.deepEqual(model.layoutPatch(view, { type: 'camera', spaceId: 'b', camera: cam }, id).patch, { spaces: [view.spaces[0], { id: 'b', name: 'Docs', camera: cam }] });
  assert.throws(() => model.layoutPatch(view, { type: 'camera', spaceId: 'x', camera: cam }, id), /ya no existe/);
  const created = model.layoutPatch(view, { type: 'space-create', name: '', camera: cam }, id);
  assert.deepEqual(created.space, { id: 'nuevo', name: 'Espacio 4', camera: cam }, 'sin nombre toma el siguiente: Principal es el 1');
  assert.equal(created.patch.spaces.length, 3);
  assert.equal(model.layoutPatch(view, { type: 'space-create', name: '  Revisión   final ', camera: cam }, id).space.name, 'Revisión final');
  const renamed = model.layoutPatch(view, { type: 'space-rename', id: 'a', name: 'Desarrollo' }, id);
  assert.deepEqual(renamed.patch.spaces.map(space => space.name), ['Desarrollo', 'Docs']);
  assert.deepEqual(renamed.patch.spaces[1], view.spaces[1], 'el otro espacio conserva su cámara');
  assert.throws(() => model.layoutPatch(view, { type: 'space-rename', id: 'a', name: '   ' }, id), /necesita un nombre/);
  assert.deepEqual(model.layoutPatch(view, { type: 'project-rename', name: ' Mesa ' }, id).patch, { name: 'Mesa' });
  const full = { ...view, spaces: Array.from({ length: 50 }, (_, index) => ({ id: `s${index}`, name: `E${index}`, camera: cam })) };
  assert.throws(() => model.layoutPatch(full, { type: 'space-create', name: 'Otro', camera: cam }, id), /hasta 50 espacios/);
});

/* ---------- Cajas de las sesiones ---------- */

test('cada sesión va donde dice el host, también en coordenadas negativas y con su tamaño', () => {
  const places = { a: { x: -4055, y: -457, width: 960, height: 720 }, b: { x: 2863, y: -40371, width: 640, height: 640 } };
  const { boxes, relocated } = model.arrangeSessions(['a', 'b'], places);
  assert.deepEqual(Object.fromEntries(boxes), places);
  assert.deepEqual(relocated, []);
});

test('las sesiones sin posición (apiladas en la misma esquina o sin caja) caen en huecos libres sin pisar nada', () => {
  const places = { a: at(0, 0, { width: 640, height: 640 }), b: at(0, 0, { width: 640, height: 640 }), c: at(0, 0, { width: 640, height: 640 }), d: { x: Number.NaN, y: 0, width: 0, height: 0 } };
  const note = { x: 700, y: 0, width: 360, height: 420 };
  const { boxes, relocated } = model.arrangeSessions(['a', 'b', 'c', 'd', 'e'], places, [note]);
  assert.deepEqual(boxes.get('a'), places.a, 'la primera se queda donde estaba');
  assert.deepEqual(relocated, ['b', 'c', 'd', 'e']);
  const all = [...boxes.values(), note];
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) assert.ok(!hit(all[i], all[j]), `se pisan ${i} y ${j}`);
  assert.deepEqual([boxes.get('e').width, boxes.get('e').height], [520, 600], 'sin caja en el host nace con el tamaño de sesión');
  assert.deepEqual([...boxes.keys()], ['a', 'b', 'c', 'd', 'e'], 'en el orden pedido');
  assert.deepEqual(model.arrangeSessions(['a', 'b', 'c', 'd', 'e'], places, [note]), { boxes, relocated }, 'mismo estado, mismo sitio');
});

test('una sesión recolocada no ocupa el sitio de otra que sí tiene posición, aunque venga después', () => {
  const places = { a: at(0, 0), b: at(0, 0), c: at(568, 0) };
  const { boxes } = model.arrangeSessions(['a', 'b', 'c'], places);
  assert.deepEqual(boxes.get('c'), places.c);
  assert.ok(!hit(boxes.get('b'), boxes.get('c')) && !hit(boxes.get('b'), boxes.get('a')));
});

test('una caja diminuta del host se pinta con el mínimo legible, sin moverla', () => {
  const { boxes, relocated } = model.arrangeSessions(['a'], { a: { x: 10, y: 20, width: 100, height: 80 } });
  assert.deepEqual(boxes.get('a'), { x: 10, y: 20, width: 380, height: 320 });
  assert.deepEqual(relocated, []);
});

test('una sesión nueva nace centrada en lo que se ve o, si está ocupado, en el hueco más cercano', () => {
  assert.deepEqual(model.spotNear(SIZE, [], { x: 1000, y: 1000 }), { x: 740, y: 670, ...SIZE });
  const taken = [at(740, 670)];
  const spot = model.spotNear(SIZE, taken, { x: 1000, y: 1000 });
  assert.ok(!hit(spot, taken[0]));
  assert.deepEqual(spot, { x: 740 + 520 + 48, y: 670, ...SIZE }, 'a igual distancia, a la derecha');
  assert.deepEqual(model.spotAfter(SIZE, [], { x: 0, y: 0 }), { x: 0, y: 0, ...SIZE });
});

test('redimensionar respeta el mínimo de la sesión', () => {
  assert.deepEqual(model.resizedSession(at(0, 0), 100.4, -50), { width: 620, height: 610 });
  assert.deepEqual(model.resizedSession(at(0, 0), -900, -900), { width: 380, height: 320 });
});

/* ---------- Imán y teclado ---------- */

test('el imán pega bordes y centros a menos de 6 px de pantalla, y cede fuera de ese alcance', () => {
  const box = at(0, 0);
  const other = at(600, 40);
  /* El borde derecho (520 + 77 = 597) queda a 3 px del izquierdo del vecino. */
  assert.deepEqual(model.snapMove(box, 77, 0, [other], 1), { dx: 80, dy: 0 });
  /* Arriba con arriba: 37 → 40. */
  assert.deepEqual(model.snapMove(box, 200, 37, [other], 1), { dx: 200, dy: 40 });
  assert.deepEqual(model.snapMove(box, 60, 20, [other], 1), { dx: 60, dy: 20 }, 'lejos no atrae');
  /* Alejado al 50 %, 6 px de pantalla son 12 del plano. */
  assert.deepEqual(model.snapMove(box, 70, 0, [other], 0.5), { dx: 80, dy: 0 });
  assert.deepEqual(model.snapMove(box, 70, 0, [other], 2), { dx: 70, dy: 0 });
  assert.deepEqual(model.snapMove(box, 15, 15, [], 1), { dx: 15, dy: 15 });
});

test('las flechas mueven 8 px, 48 con Mayús; otra tecla no es un movimiento', () => {
  assert.deepEqual(model.nudgeOf('ArrowLeft', false), { dx: -8, dy: 0 });
  assert.deepEqual(model.nudgeOf('ArrowDown', true), { dx: 0, dy: 48 });
  assert.equal(model.nudgeOf('Enter', false), undefined);
  assert.deepEqual(model.placed(10.6, -3.2), { x: 11, y: -3 });
});

/* ---------- Proyectos ---------- */

test('recientes: el abierto primero, después los más usados y el último abierto', () => {
  const projects = [
    { id: 'a', name: 'alfa', path: '/a', uses: 1, lastAccessAt: '2026-12-01T00:00:00.000Z' },
    { id: 'b', name: 'beta', path: '/b', uses: 9 },
    { id: 'c', name: 'gama', path: '/c', uses: 1, lastAccessAt: '2026-12-05T00:00:00.000Z' },
    { id: 'd', name: 'delta', path: '/d', uses: 0 },
  ];
  assert.deepEqual(model.sortProjects(projects, 'd').map(project => project.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(model.sortProjects(projects, undefined).map(project => project.id), ['b', 'c', 'a', 'd']);
});

/* ---------- Frontera con el host ---------- */

test('del proyecto del host se leen cámara, espacios válidos y las cajas de las sesiones y las terminales (no de otros nodos)', () => {
  const layout = host.readLayout({
    camera: { x: -5, y: 7, zoom: 0.5 },
    spaces: [{ id: 'a', name: 'Dev', camera: { x: 1, y: 2, zoom: 1 } }, { id: 'a', name: 'Repetido', camera: { x: 0, y: 0, zoom: 1 } }, { id: 'roto', name: 'Sin cámara' }, 'basura'],
    nodes: [
      { id: 's1', type: 'terminal', x: -100, y: 40, width: 640, height: 640, data: { chat: { provider: 'claude' }, spaceId: 'a' } },
      { id: 's2', type: 'terminal', x: 0, y: 0, width: 960, height: 720, data: { chat: { provider: 'codex' } } },
      { id: 't1', type: 'terminal', x: 5, y: 5, width: 640, height: 640, data: {} },
      { id: 'n1', type: 'note', x: 9, y: 9, width: 300, height: 300, data: { text: 'hola' } },
      { id: 's3', type: 'terminal', data: { chat: { provider: 'claude' } } },
    ],
  });
  assert.deepEqual(layout, {
    camera: { x: -5, y: 7, zoom: 0.5 },
    spaces: [{ id: 'a', name: 'Dev', camera: { x: 1, y: 2, zoom: 1 } }],
    sessions: { s1: { x: -100, y: 40, width: 640, height: 640, spaceId: 'a' }, s2: { x: 0, y: 0, width: 960, height: 720 }, t1: { x: 5, y: 5, width: 640, height: 640 } },
  });
  assert.deepEqual(host.readLayout({ nodes: [] }), { camera: { x: 0, y: 0, zoom: 1 }, spaces: [], sessions: {} }, 'un host sin cámara ni espacios no rompe la foto');
});

test('los proyectos del host llevan su uso; lo incompleto no se lista', () => {
  const projects = host.readProjects({ workspaces: [
    { id: 'a', name: 'alfa', path: '/enlace/a', canonicalPath: '/a', usage: { count: 3, lastAccessAt: '2026-12-01T00:00:00.000Z' } },
    { id: 'b', name: 'beta', path: '/b' },
    { id: 'c', name: '', path: '/c' },
    { name: 'sin id', path: '/d' },
  ] });
  assert.deepEqual(projects, [{ id: 'a', name: 'alfa', path: '/a', uses: 3, lastAccessAt: '2026-12-01T00:00:00.000Z' }, { id: 'b', name: 'beta', path: '/b', uses: 0 }]);
  assert.deepEqual(host.readProjects(null), []);
});

test('lo que envía el renderer se valida entero: cajas, sitio de la sesión y cambios de layout', () => {
  assert.deepEqual(host.sessionBoxSchema.parse({ x: -40, y: 12.5 }), { x: -40, y: 12.5 });
  assert.throws(() => host.sessionBoxSchema.parse({}), /Falta qué cambiar/);
  assert.throws(() => host.sessionBoxSchema.parse({ width: 20 }));
  assert.throws(() => host.sessionBoxSchema.parse({ x: 1, data: {} }));
  assert.throws(() => host.sessionBoxSchema.parse({ x: 1e9 }));
  assert.throws(() => host.sessionPlaceSchema.parse({ x: 0, y: 0, width: 520, height: 660, spaceId: '../x' }));
  assert.equal(host.layoutChangeSchema.parse({ type: 'camera', spaceId: '', camera: { x: 0, y: 0, zoom: 1 } }).type, 'camera');
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'camera', spaceId: '', camera: { x: 0, y: 0, zoom: 9 } }));
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'space-rename', id: 'a', name: '   ' }));
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'project-rename', name: 'x', path: '/otra' }));
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'space-explode', id: 'a' }));
  assert.equal(host.layoutChangeSchema.parse({ type: 'space-remove', id: 'a' }).id, 'a');
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'space-remove', id: '' }), undefined, 'el principal no se borra');
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'space-order', id: 'a', to: -1 }));
  assert.deepEqual(host.layoutChangeSchema.parse({ type: 'nodes-space', ids: ['s1'], spaceId: '' }).ids, ['s1']);
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'nodes-space', ids: [], spaceId: 'a' }));
  assert.throws(() => host.layoutChangeSchema.parse({ type: 'nodes-space', ids: ['../x'], spaceId: 'a' }));
  assert.deepEqual(host.boxPatch({ x: 10, y: 20, width: 640, height: 640 }, { x: 10.2, y: 99.6, width: 640 }), { y: 100 }, 'solo viaja lo que cambia, en enteros');
});

test('una carpeta sin repositorio dice por qué no se abre; un repositorio sin commits sí da su rama', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-layout-git-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const plain = path.join(home, 'suelta'), repo = path.join(home, 'repo');
  await mkdir(plain); await mkdir(path.join(repo, 'dentro'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'trabajo', repo]);
  await assert.rejects(host.gitRoot(plain), error => error.message.includes(`«${plain}» no es un repositorio Git`) && error.message.includes('git init'));
  await assert.rejects(host.gitRoot(path.join(home, 'no-existe')), /la carpeta no existe o Git no está instalado/);
  assert.equal(await host.gitRoot(path.join(repo, 'dentro')), repo);
  assert.equal(await host.branchOf(repo), 'trabajo');
  assert.equal(await host.branchOf(plain), '');
  assert.equal(plainError(new Error(`Error invoking remote method 'workspace:open': Error: ${host.notGitMessage(plain)}`)).message, host.notGitMessage(plain));
});

/* ---------- El controlador contra un host por socket real ---------- */

async function fakeHost(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-layout-')), socketPath = path.join(home, 'host.sock');
  const repos = {};
  for (const name of ['uno', 'dos']) {
    repos[name] = path.join(home, name);
    execFileSync('git', ['init', '-q', '-b', 'main', repos[name]]);
    execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'inicio'], { cwd: repos[name] });
  }
  await mkdir(path.join(home, 'suelta'));
  const chat = { provider: 'claude', running: false, model: null, reasoning: {}, messages: [], queue: [] };
  const workspaces = [
    { id: 'w1', name: 'uno', path: repos.uno, canonicalPath: repos.uno, camera: { x: -30, y: 10, zoom: 0.5 }, spaces: [{ id: 'sp1', name: 'Dev', camera: { x: 0, y: 0, zoom: 1 } }], usage: { count: 2, lastAccessAt: '2026-12-01T00:00:00.000Z' },
      nodes: [
        { id: 's1', title: 'Una', type: 'terminal', x: 0, y: 0, width: 640, height: 640, data: { chat: { provider: 'claude' }, cwd: '/x' } },
        { id: 's2', title: 'Otra', type: 'terminal', x: -900, y: 300, width: 960, height: 720, data: { chat: { provider: 'claude' }, spaceId: 'sp1' } },
        { id: 'n1', title: 'Nota', type: 'note', x: 50, y: 50, width: 300, height: 300, data: { text: 'hola' } },
        { id: 't1', title: 'Terminal 1', type: 'terminal', x: 2000, y: 0, width: 640, height: 640, data: { sessionId: 'pty1' } },
      ] },
    { id: 'w2', name: 'dos', path: repos.dos, canonicalPath: repos.dos, camera: { x: 0, y: 0, zoom: 1 }, usage: { count: 7, lastAccessAt: '2026-12-02T00:00:00.000Z' }, nodes: [] },
  ];
  const calls = [], peers = new Set();
  const answer = ({ method, payload = {} }) => {
    calls.push({ method, payload });
    const workspace = workspaces.find(item => item.id === (payload.workspaceId ?? payload.id));
    if (method === 'workspace.open') return workspaces.find(item => item.canonicalPath === payload.path);
    if (method === 'state.get') return { workspaces: payload.workspaceId ? [workspace] : workspaces };
    if (method === 'chat.get') return chat;
    if (method === 'chat.models') return { items: [] };
    if (method === 'node.update') { const node = workspace.nodes.find(item => item.id === payload.id); Object.assign(node, payload.patch); return node; }
    if (method === 'node.create') { const node = { id: `s${workspace.nodes.length + 1}`, title: payload.title, type: payload.type, x: payload.x ?? 0, y: payload.y ?? 0, width: payload.width ?? 640, height: payload.height ?? 640, data: payload.data }; workspace.nodes.push(node); return node; }
    if (method === 'workspace.update') { Object.assign(workspace, payload.patch); return workspace; }
    // Como el host: `terminal.create` da al nodo su carpeta y su rama, o deja el motivo si no puede.
    if (method === 'terminal.create') {
      const node = workspace.nodes.find(item => item.id === payload.nodeId);
      if (node.title === 'Sin copia') { node.data = { ...node.data, launchState: 'failed', launchError: 'git worktree add falló' }; throw new Error('git worktree add falló'); }
      node.data = { ...node.data, sessionId: `pty-${node.id}`, launchState: 'ready', cwd: `/datos/worktrees/w1/${node.id}`, worktree: { path: `/datos/worktrees/w1/${node.id}`, branch: `phantom/terminal-${node.id}` } };
      return { session: { id: `pty-${node.id}` }, node };
    }
    if (method === 'terminal.close') { workspace.nodes = workspace.nodes.filter(item => item.id !== payload.nodeId); return { ok: true }; }
    throw new Error(`Método inesperado: ${method}`);
  };
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1);
        let reply; try { reply = { id: message.id, result: answer(message) }; } catch (error) { reply = { id: message.id, error: { message: error.message } }; }
        socket.write(`${JSON.stringify(reply)}\n`);
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const previous = process.env.PHANTOM_HOST_SOCKET; process.env.PHANTOM_HOST_SOCKET = socketPath;
  const seen = { state: undefined };
  const controller = new WorkspaceController(next => { seen.state = next; }, async () => {});
  t.after(async () => {
    controller.close(); if (previous === undefined) delete process.env.PHANTOM_HOST_SOCKET; else process.env.PHANTOM_HOST_SOCKET = previous;
    for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true });
  });
  return { controller, seen, calls, workspaces, repos, home };
}

test('la foto trae el layout del host y mover, redimensionar y crear una sesión se guardan con node.update / node.create', async t => {
  const { controller, seen, calls, workspaces, repos } = await fakeHost(t);
  await controller.open(repos.uno);
  await until(() => seen.state?.sessions.length === 2 && seen.state.projects.length === 2);
  assert.deepEqual(seen.state.layout, {
    camera: { x: -30, y: 10, zoom: 0.5 },
    spaces: [{ id: 'sp1', name: 'Dev', camera: { x: 0, y: 0, zoom: 1 } }],
    sessions: { s1: { x: 0, y: 0, width: 640, height: 640 }, s2: { x: -900, y: 300, width: 960, height: 720, spaceId: 'sp1' }, t1: { x: 2000, y: 0, width: 640, height: 640 } },
  });
  assert.deepEqual(seen.state.projects.map(project => [project.id, project.branch, project.uses]), [['w1', 'main', 2], ['w2', 'main', 7]], 'el abierto primero; la rama la da Git');

  await controller.moveSession('s1', { x: -120.4, y: 64, width: 640 });
  assert.deepEqual(calls.findLast(call => call.method === 'node.update').payload, { workspaceId: 'w1', id: 's1', patch: { x: -120, y: 64 } }, 'no viaja `data`: el host conserva chat, cwd y espacio');
  assert.deepEqual(seen.state.layout.sessions.s1, { x: -120, y: 64, width: 640, height: 640 });
  assert.equal(workspaces[0].nodes[0].data.cwd, '/x');
  await controller.moveSession('s1', { width: 700, height: 500 });
  assert.deepEqual(seen.state.layout.sessions.s1, { x: -120, y: 64, width: 700, height: 500 });
  const updates = calls.filter(call => call.method === 'node.update').length;
  await controller.moveSession('s1', { x: -120 });
  assert.equal(calls.filter(call => call.method === 'node.update').length, updates, 'lo que no cambia no se escribe');
  await assert.rejects(controller.moveSession('n1', { x: 1 }), /no pertenece al proyecto abierto/, 'una nota no se mueve por la puerta de las sesiones');
  await assert.rejects(controller.moveSession('fantasma', { x: 1 }), /no pertenece al proyecto abierto/);
  await controller.moveSession('t1', { x: 2100.6, height: 400 });
  assert.deepEqual(calls.findLast(call => call.method === 'node.update').payload, { workspaceId: 'w1', id: 't1', patch: { x: 2101, height: 400 } }, 'una terminal se mueve y redimensiona como una sesión, sin tocar su `data`');
  assert.deepEqual(seen.state.layout.sessions.t1, { x: 2101, y: 0, width: 640, height: 400 });
  assert.equal(workspaces[0].nodes.find(node => node.id === 't1').data.sessionId, 'pty1');

  const session = await controller.createSession('Nueva', { x: 700, y: -20, width: 520, height: 660, spaceId: 'sp1' });
  const created = calls.findLast(call => call.method === 'node.create').payload;
  assert.deepEqual([created.x, created.y, created.width, created.height, created.data], [700, -20, 520, 660, { chat: { provider: 'claude' }, spaceId: 'sp1' }]);
  await until(() => seen.state.layout.sessions[session.id]);
  assert.deepEqual(seen.state.layout.sessions[session.id], { x: 700, y: -20, width: 520, height: 660, spaceId: 'sp1' });
  await assert.rejects(controller.createSession('Perdida', { x: 0, y: 0, width: 520, height: 660, spaceId: 'borrado' }), /ya no existe/);

  // Como la app anterior: tras `node.create`, `terminal.create` en ese nodo le da worktree y rama propios.
  const order = calls.map(call => call.method), at = order.lastIndexOf('node.create');
  assert.equal(order[at + 1], 'terminal.create', 'la copia se reserva antes de leer la conversación: un mensaje no puede adelantarse');
  assert.deepEqual(calls[at + 1].payload, { workspaceId: 'w1', nodeId: session.id, cols: 80, rows: 24 });
  assert.equal(workspaces[0].nodes.find(node => node.id === session.id).data.worktree.branch, `phantom/terminal-${session.id}`);
  // Si el host no puede dar la copia, la sesión existe igual (como en la app anterior) y el motivo queda en el nodo.
  const bare = await controller.createSession('Sin copia');
  assert.equal(workspaces[0].nodes.find(node => node.id === bare.id).data.launchError, 'git worktree add falló');
  // Cerrar va por `terminal.close`: el host rechaza `node.remove` con el PTY del worktree en marcha.
  await controller.command(session.id, { type: 'close' });
  assert.deepEqual(calls.findLast(call => call.method === 'terminal.close').payload, { workspaceId: 'w1', nodeId: session.id });
  assert.equal(calls.some(call => call.method === 'node.remove'), false);
});

test('una terminal que el host ya tiene y esta foto aún no se puede mover: se relee antes de darla por ajena', async t => {
  const { controller, seen, calls, workspaces, repos } = await fakeHost(t);
  await controller.open(repos.uno);
  await until(() => seen.state?.sessions.length === 2);
  // La crea el controlador de terminales por su cuenta: aquí no ha llegado todavía ningún `state.changed`.
  workspaces[0].nodes.push({ id: 't2', title: 'Terminal 2', type: 'terminal', x: 0, y: 0, width: 680, height: 520, data: { sessionId: 'pty2' } });
  await controller.moveSession('t2', { x: 728, y: 0 });
  assert.deepEqual(calls.findLast(call => call.method === 'node.update').payload, { workspaceId: 'w1', id: 't2', patch: { x: 728 } });
  assert.deepEqual(seen.state.layout.sessions.t2, { x: 728, y: 0, width: 680, height: 520 });
  await controller.changeLayout('w1', { type: 'nodes-space', ids: ['t2'], spaceId: 'sp1' }).catch(() => {});
  await assert.rejects(controller.moveSession('fantasma', { x: 1 }), /no pertenece al proyecto abierto/, 'lo que el host no tiene sigue sin ser del proyecto');
});

test('cámara, espacios y nombre se guardan con workspace.update, solo en el proyecto para el que se pidieron', async t => {
  const { controller, seen, calls, repos, home } = await fakeHost(t);
  await controller.open(repos.uno);
  await until(() => seen.state?.sessions.length === 2);
  const updates = () => calls.filter(call => call.method === 'workspace.update');

  await controller.changeLayout('w1', { type: 'camera', spaceId: '', camera: { x: -30, y: 10, zoom: 0.5 } });
  assert.equal(updates().length, 0, 'la misma cámara no se vuelve a guardar');
  await controller.changeLayout('w1', { type: 'camera', spaceId: '', camera: { x: 44, y: 55, zoom: 1.2 } });
  assert.deepEqual(updates().at(-1).payload, { id: 'w1', patch: { camera: { x: 44, y: 55, zoom: 1.2 } } });
  await controller.changeLayout('w1', { type: 'camera', spaceId: 'sp1', camera: { x: 7, y: 8, zoom: 2 } });
  assert.deepEqual(updates().at(-1).payload.patch, { spaces: [{ id: 'sp1', name: 'Dev', camera: { x: 7, y: 8, zoom: 2 } }] });

  const space = await controller.changeLayout('w1', { type: 'space-create', name: 'Revisión', camera: { x: 0, y: 0, zoom: 1 } });
  assert.match(space.id, /^[0-9a-f-]{36}$/, 'el host exige un UUID por espacio');
  assert.deepEqual(seen.state.layout.spaces.map(item => item.name), ['Dev', 'Revisión']);
  assert.deepEqual(seen.state.layout.spaces[0].camera, { x: 7, y: 8, zoom: 2 }, 'crear un espacio no pisa la cámara de otro');
  await controller.changeLayout('w1', { type: 'space-rename', id: space.id, name: 'Docs' });
  assert.deepEqual(seen.state.layout.spaces.map(item => item.name), ['Dev', 'Docs']);

  await controller.changeLayout('w1', { type: 'project-rename', name: 'Mesa nueva' });
  assert.equal(seen.state.project.name, 'Mesa nueva');
  await until(() => seen.state.projects.find(project => project.id === 'w1')?.name === 'Mesa nueva');

  /* Una carpeta sin Git no cambia nada: el proyecto abierto sigue. */
  await assert.rejects(controller.open(path.join(home, 'suelta')), /no es un repositorio Git/);
  assert.equal(seen.state.project.id, 'w1');
  await controller.moveSession('s1', { x: 5 });

  /* Se cambia de proyecto por id; la cámara que llega tarde del anterior no cae en el nuevo. */
  await controller.open(controller.projectPath('w2'));
  await until(() => seen.state.project.id === 'w2' && seen.state.sessions.length === 0);
  assert.deepEqual(seen.state.layout, { camera: { x: 0, y: 0, zoom: 1 }, spaces: [], sessions: {} });
  const before = updates().length;
  await assert.rejects(controller.changeLayout('w1', { type: 'camera', spaceId: '', camera: { x: 1, y: 1, zoom: 1 } }), /El proyecto cambió/);
  assert.equal(updates().length, before);
});

test('mover de espacio, reordenar y borrar un espacio: los nodos conservan su data y nada se pierde', async t => {
  const { controller, seen, calls, workspaces, repos } = await fakeHost(t);
  await controller.open(repos.uno);
  await until(() => seen.state?.sessions.length === 2);
  const node = id => workspaces[0].nodes.find(item => item.id === id);

  /* Una sesión y una nota pasan a «Dev»; lo demás de su data sigue. */
  await controller.changeLayout('w1', { type: 'nodes-space', ids: ['s1', 'n1'], spaceId: 'sp1' });
  assert.deepEqual(node('s1').data, { chat: { provider: 'claude' }, cwd: '/x', spaceId: 'sp1' });
  assert.deepEqual(node('n1').data, { text: 'hola', spaceId: 'sp1' });
  await until(() => seen.state.objects.find(item => item.id === 'n1')?.spaceId === 'sp1');
  const before = calls.length;
  await controller.changeLayout('w1', { type: 'nodes-space', ids: ['s1'], spaceId: 'sp1' });
  assert.equal(calls.slice(before).filter(call => call.method === 'node.update').length, 0, 'ya estaba ahí: no se escribe');
  await assert.rejects(controller.changeLayout('w1', { type: 'nodes-space', ids: ['ajeno'], spaceId: 'sp1' }), /no pertenece/);
  await assert.rejects(controller.changeLayout('w1', { type: 'nodes-space', ids: ['s1'], spaceId: 'borrado' }), /ya no existe/);
  await controller.changeLayout('w1', { type: 'nodes-space', ids: ['s1'], spaceId: '' });
  assert.deepEqual(node('s1').data, { chat: { provider: 'claude' }, cwd: '/x' }, 'al principal es no llevar spaceId');

  /* Orden. */
  const second = await controller.changeLayout('w1', { type: 'space-create', name: 'QA', camera: { x: 0, y: 0, zoom: 1 } });
  await controller.changeLayout('w1', { type: 'space-order', id: second.id, to: 0 });
  assert.deepEqual(seen.state.layout.spaces.map(item => item.name), ['QA', 'Dev']);

  /* Borrar «Dev»: primero sus nodos al principal, después el espacio. */
  const mark = calls.length;
  await controller.changeLayout('w1', { type: 'space-remove', id: 'sp1' });
  const after = calls.slice(mark).filter(call => call.method === 'node.update' || call.method === 'workspace.update').map(call => `${call.method}:${call.payload.id}`);
  assert.deepEqual(after, ['node.update:s2', 'node.update:n1', 'workspace.update:w1']);
  assert.equal(node('s2').data.spaceId, undefined);
  assert.equal(node('n1').data.spaceId, undefined);
  assert.deepEqual(node('n1').data, { text: 'hola' });
  assert.deepEqual(seen.state.layout.spaces.map(item => item.name), ['QA']);
});
