import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';

const notice = await loadModule('../src/main/shell/notice.ts');
const instance = await loadModule('../src/main/shell/instance.ts');
const permissions = await loadModule('../src/main/shell/permissions.ts');
const menu = await loadModule('../src/main/shell/menu.ts');
const service = await loadModule('../src/main/shell/host-service.ts');

const item = (id, fields = {}) => ({ id, projectId: 'p1', projectName: 'Proyecto', nodeId: id, source: 'chat', kind: 'permission', notice: 'interrupt', title: `Sesión ${id}`, ask: 'Bash: npm test', ...fields });
const snapshot = (items, status = { state: 'connected' }) => ({ revision: 1, status, projects: [], items });
const loud = { doNotDisturb: false, sound: true };

test('la cuenta de la bandeja sale de los avisos y no cuenta nada sin conexión con el host', () => {
  assert.equal(notice.needCount(null), 0);
  assert.equal(notice.needCount(snapshot([item('a'), item('b', { notice: 'waits', kind: 'review' })])), 2);
  assert.equal(notice.needCount(snapshot([item('a')], { state: 'off', message: 'Host desconectado' })), 0);
  assert.equal(notice.needLabel(0), 'Nadie te necesita');
  assert.equal(notice.needLabel(1), '1 te necesita');
  assert.equal(notice.needLabel(3), '3 te necesitan');
  assert.equal(notice.needLabel(-2), 'Nadie te necesita');
  assert.equal(notice.trayTooltip(0), 'Phantom Workspace');
  assert.equal(notice.trayTooltip(2), 'Phantom Workspace · 2 te necesitan');
});

test('solo se avisa de lo que pasa a necesitar a Carlos: lo nuevo que interrumpe, una vez', () => {
  const first = notice.arrivals(null, snapshot([item('a'), item('r', { notice: 'waits', kind: 'review' })]));
  assert.deepEqual(first.fresh.map(entry => entry.id), ['a'], 'una revisión espera sin interrumpir: no salta');
  const same = notice.arrivals(first.seen, snapshot([item('a')]));
  assert.deepEqual(same.fresh, [], 'el mismo aviso no se repite en cada foto');
  const more = notice.arrivals(same.seen, snapshot([item('a'), item('b', { kind: 'question', ask: '¿Sigo?' })]));
  assert.deepEqual(more.fresh.map(entry => entry.id), ['b']);
  const changed = notice.arrivals(more.seen, snapshot([item('a', { ask: 'Bash: rm -rf dist' }), item('b', { kind: 'question', ask: '¿Sigo?' })]));
  assert.deepEqual(changed.fresh.map(entry => entry.id), ['a'], 'la misma sesión pide otra cosa: es un aviso nuevo');
  const gone = notice.arrivals(changed.seen, snapshot([]));
  const back = notice.arrivals(gone.seen, snapshot([item('a', { ask: 'Bash: rm -rf dist' })]));
  assert.deepEqual(back.fresh.map(entry => entry.id), ['a'], 'resuelto y vuelto a pedir: avisa otra vez');
});

test('un corte del host no repite al reconectar lo que ya se avisó', () => {
  const before = notice.arrivals(null, snapshot([item('a')]));
  const cut = notice.arrivals(before.seen, snapshot([], { state: 'off', message: 'Host desconectado' }));
  assert.deepEqual(cut.fresh, []);
  const after = notice.arrivals(cut.seen, snapshot([item('a'), item('b')]));
  assert.deepEqual(after.fresh.map(entry => entry.id), ['b']);
});

test('la notificación respeta el foco, «no molestar» y el sonido, y resume cuando llegan varios', () => {
  const one = [item('a', { projectName: 'phantom', title: 'Despliegue' })];
  assert.equal(notice.planNotice(one, { focused: true, preferences: loud }), null, 'con la ventana enfocada ya se ve en la isla');
  assert.equal(notice.planNotice(one, { focused: false, preferences: { doNotDisturb: true, sound: true } }), null);
  assert.equal(notice.planNotice([], { focused: false, preferences: loud }), null);
  assert.deepEqual(notice.planNotice(one, { focused: false, preferences: loud }), { title: 'phantom · Despliegue', body: 'Permiso: Bash: npm test', silent: false, itemId: 'a' });
  assert.equal(notice.planNotice(one, { focused: false, preferences: { doNotDisturb: false, sound: false } }).silent, true);
  const many = notice.planNotice([item('a'), item('b', { kind: 'question' }), item('c'), item('d'), item('e')], { focused: false, preferences: loud });
  assert.equal(many.title, '5 te necesitan');
  assert.equal(many.itemId, 'a', 'el clic lleva al primero');
  assert.match(many.body, /Proyecto · Sesión b \(pregunta\)/);
  assert.match(many.body, /y 2 más$/);
  const long = notice.planNotice([item('a', { ask: 'x'.repeat(1000) })], { focused: false, preferences: loud });
  assert.ok(long.body.length <= 300);
  assert.deepEqual(notice.DEFAULT_PREFERENCES, loud, 'sin Ajustes conectado: avisa y suena');
});

test('el menú de la bandeja dice cuántos te necesitan y cada fila lleva a su aviso', () => {
  const opened = [];
  const actions = { showWindow() { opened.push('window'); }, openItem(id) { opened.push(id); }, quit() { opened.push('quit'); } };
  const empty = menu.trayMenu(null, actions);
  assert.deepEqual(empty.map(entry => entry.label ?? entry.type), ['Nadie te necesita', 'separator', 'Abrir Phantom Workspace', 'Salir']);
  const items = Array.from({ length: 8 }, (_, index) => item(`s${index}`));
  const full = menu.trayMenu(snapshot(items), actions);
  assert.equal(full[0].label, '8 te necesitan');
  assert.equal(full[0].enabled, false);
  assert.equal(full[1].label, 'Proyecto · Sesión s0');
  assert.equal(full[7].label, 'y 2 más');
  full[2].click(); full.at(-2).click(); full.at(-1).click();
  assert.deepEqual(opened, ['s1', 'window', 'quit']);
  assert.equal(menu.trayMenu(snapshot(items, { state: 'off', message: 'x' }), actions)[0].label, 'Nadie te necesita');
});

test('el menú de la app distingue cerrar la ventana de salir y solo ofrece las DevTools sin empaquetar', () => {
  const actions = { showWindow() {}, openFolder() {}, closeWindow() {}, quit() {} };
  const packaged = menu.appMenu(actions, { platform: 'linux', packaged: true, background: true });
  assert.deepEqual(packaged.map(entry => entry.label), ['Phantom Workspace', 'Editar', 'Ver']);
  const [app, , view] = packaged;
  assert.deepEqual(app.submenu.map(entry => entry.label ?? entry.type), ['Abrir ventana', 'Abrir carpeta…', 'separator', 'Cerrar ventana (Phantom sigue abierto)', 'Salir']);
  assert.equal(app.submenu.at(-1).click, actions.quit);
  assert.equal(app.submenu.at(-1).accelerator, 'CmdOrCtrl+Q');
  assert.deepEqual(view.submenu.map(entry => entry.role), ['togglefullscreen']);
  const dev = menu.appMenu(actions, { platform: 'linux', packaged: false, background: false });
  assert.equal(dev[0].submenu[3].label, 'Cerrar ventana');
  assert.deepEqual(dev[2].submenu.map(entry => entry.role), ['togglefullscreen', 'reload', 'toggleDevTools']);
  assert.equal(menu.appMenu(actions, { platform: 'darwin', packaged: true, background: true }).at(-1).role, 'windowMenu');
});

test('una invocación trae como carpeta la primera que existe; los interruptores y la ruta de la app se ignoran', () => {
  const exists = path => ['/home/c/proyecto', '/work/relativa', '/home/c/app', '/con espacio'].includes(path);
  const from = (argv, packaged, cwd = '/work') => instance.folderFromArgv({ argv, cwd, packaged }, exists);
  assert.equal(from(['/opt/phantom-desktop', '--no-sandbox', '/home/c/proyecto'], true), '/home/c/proyecto');
  assert.equal(from(['/opt/phantom-desktop'], true), undefined);
  assert.equal(from(['/opt/phantom-desktop', '--flag=/home/c/proyecto', '/no/existe'], true), undefined);
  assert.equal(from(['/opt/phantom-desktop', 'relativa'], true), '/work/relativa');
  assert.equal(from(['/opt/phantom-desktop', 'file:///con%20espacio'], true), '/con espacio');
  assert.equal(from(['electron', '/home/c/app'], false), undefined, 'sin empaquetar, el primer argumento es la app');
  assert.equal(from(['electron', '--no-sandbox', '/home/c/app', '/home/c/proyecto'], false), '/home/c/proyecto');
});

test('permisos: solo micrófono y escribir en el portapapeles, y solo para el marco principal de la ventana propia', () => {
  const ask = (permission, fields = {}) => permissions.permissionAllowed({ permission, ownMainFrame: true, ...fields });
  assert.equal(ask('media', { mediaTypes: ['audio'] }), true);
  assert.equal(ask('media', { mediaTypes: ['video'] }), false);
  assert.equal(ask('media', { mediaTypes: ['audio', 'video'] }), false);
  assert.equal(ask('media', {}), false, 'media sin tipo no se concede');
  assert.equal(ask('media', { mediaTypes: [] }), false);
  assert.equal(ask('clipboard-sanitized-write'), true);
  for (const denied of ['clipboard-read', 'notifications', 'geolocation', 'display-capture', 'fullscreen', 'openExternal', 'midi', 'pointerLock', 'hid', 'serial', 'usb', 'fileSystem', 'idle-detection', 'window-management', 'desconocido']) {
    assert.equal(ask(denied), false, denied);
  }
  assert.equal(permissions.permissionAllowed({ permission: 'media', ownMainFrame: false, mediaTypes: ['audio'] }), false, 'un iframe o un contenido ajeno no hereda el micrófono');

  const handlers = {};
  const session = {
    setPermissionRequestHandler(handler) { handlers.request = handler; },
    setPermissionCheckHandler(handler) { handlers.check = handler; },
    setDevicePermissionHandler(handler) { handlers.device = handler; },
  };
  const own = { id: 1 }, foreign = { id: 2 };
  permissions.guardPermissions(session, contents => contents === own);
  const request = (contents, permission, details) => { let granted; handlers.request(contents, permission, value => { granted = value; }, details); return granted; };
  assert.equal(request(own, 'media', { mediaTypes: ['audio'], isMainFrame: true }), true);
  assert.equal(request(own, 'media', { mediaTypes: ['audio'], isMainFrame: false }), false);
  assert.equal(request(foreign, 'media', { mediaTypes: ['audio'], isMainFrame: true }), false);
  assert.equal(request(own, 'notifications', { isMainFrame: true }), false);
  assert.equal(handlers.check(own, 'media', 'file://', { mediaType: 'audio', isMainFrame: true }), true);
  assert.equal(handlers.check(own, 'media', 'file://', { mediaType: 'video', isMainFrame: true }), false);
  assert.equal(handlers.check(own, 'media', 'file://', { mediaType: 'unknown', isMainFrame: true }), false);
  assert.equal(handlers.check(null, 'media', 'file://', { mediaType: 'audio', isMainFrame: true }), false);
  assert.equal(handlers.check(own, 'geolocation', 'file://', { isMainFrame: true }), false);
  assert.equal(handlers.device(), false);
});

test('el host se arranca pidiéndoselo a systemd, y solo si su unidad está instalada', async () => {
  const calls = [];
  const systemd = (states, start = { code: 0, stdout: '', stderr: '' }) => async (file, args) => {
    calls.push([file, ...args]);
    if (args.includes('show')) return { code: 0, stdout: `LoadState=${states.load}\nActiveState=${states.active}\n`, stderr: '' };
    return start;
  };
  assert.deepEqual(await service.hostService('linux', systemd({ load: 'not-found', active: 'inactive' })),
    { available: false, reason: 'La unidad phantom-workspace-host.service no está instalada (apps/desktop/packaging/README.md)' });
  assert.deepEqual(await service.hostService('linux', systemd({ load: 'loaded', active: 'inactive' })), { available: true, unit: 'phantom-workspace-host.service', active: false });
  assert.deepEqual(await service.hostService('linux', systemd({ load: 'loaded', active: 'active' })), { available: true, unit: 'phantom-workspace-host.service', active: true });
  assert.equal((await service.hostService('darwin', systemd({ load: 'loaded', active: 'active' }))).available, false);
  assert.deepEqual(await service.hostService('linux', async () => ({ code: 1, stdout: '', stderr: 'Failed to connect to bus: No medium found\n' })), { available: false, reason: 'Failed to connect to bus: No medium found' });

  calls.length = 0;
  await service.startHostService('linux', systemd({ load: 'loaded', active: 'inactive' }));
  assert.deepEqual(calls.at(-1), ['systemctl', '--user', 'start', 'phantom-workspace-host.service']);
  assert.ok(calls.every(call => call[0] === 'systemctl' && call[1] === '--user'), 'nunca lanza el host por su cuenta');

  calls.length = 0;
  await assert.rejects(service.startHostService('linux', systemd({ load: 'not-found', active: 'inactive' })), /no está instalada/);
  assert.equal(calls.some(call => call.includes('start')), false, 'sin unidad no se intenta arrancar nada');
  await assert.rejects(service.startHostService('linux', systemd({ load: 'loaded', active: 'failed' }, { code: 1, stdout: '', stderr: 'Job for phantom-workspace-host.service failed.\n' })), /Job for phantom-workspace-host.service failed/);
});

test('«no molestar» y «aviso del sistema» de Ajustes apagan la notificación; el sonido solo la silencia', () => {
  const one = [item('a')];
  const from = notices => notice.planNotice(one, { focused: false, preferences: notice.shellPreferences({ sound: true, systemNotice: true, doNotDisturb: false, muted: [], ...notices }) });
  assert.equal(from({}).itemId, 'a', 'con todo encendido se notifica');
  assert.equal(from({ doNotDisturb: true }), null, '«no molestar» vigente: sin notificación');
  assert.equal(from({ systemNotice: false }), null, 'sin «aviso del sistema»: sin notificación');
  assert.equal(from({ systemNotice: false, doNotDisturb: true }), null);
  assert.equal(from({ sound: false }).silent, true, 'sin sonido se notifica en silencio');
  assert.deepEqual(notice.shellPreferences({ sound: false, systemNotice: true, doNotDisturb: false, muted: ['s1'] }), { doNotDisturb: false, sound: false, muted: ['s1'] });
});

test('una sesión sin vigilar no notifica; las demás sí, y la bandeja la sigue contando', () => {
  const preferences = notice.shellPreferences({ sound: true, systemNotice: true, doNotDisturb: false, muted: ['a', 'c'] });
  const arrived = [item('a'), item('b', { kind: 'question', ask: '¿Sigo?' }), item('c')];
  assert.equal(notice.planNotice([item('a')], { focused: false, preferences }), null, 'solo llegó la que está en pausa');
  assert.deepEqual(notice.planNotice(arrived, { focused: false, preferences }), { title: 'Proyecto · Sesión b', body: 'Pregunta: ¿Sigo?', silent: false, itemId: 'b' }, 'una sola notificación, la de la sesión vigilada');
  // El aviso agregado de tareas del proyecto no tiene nodo: no se puede pausar.
  const feed = item('feed:p1', { nodeId: undefined, source: 'feed' });
  assert.equal(notice.planNotice([feed], { focused: false, preferences: { ...preferences, muted: ['feed:p1'] } }).itemId, 'feed:p1');
  assert.deepEqual(notice.watched(arrived, ['a', 'c']).map(entry => entry.id), ['b']);
  assert.deepEqual(notice.watched(arrived).map(entry => entry.id), ['a', 'b', 'c']);
  // Lo que ya se vio en pausa no salta al volver a vigilar: `arrivals` lo dio por visto.
  const first = notice.arrivals(null, snapshot(arrived));
  assert.equal(notice.arrivals(first.seen, snapshot(arrived)).fresh.length, 0);
  assert.equal(notice.needCount(snapshot(arrived)), 3, 'la bandeja cuenta todo lo que te necesita');
});
