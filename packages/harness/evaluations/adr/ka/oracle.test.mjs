// Oráculo oculto de K-A («Avisos sin ruido»). Se ejecuta con `node --test` y ADR_WORKSPACE apuntando a la raíz del
// workspace evaluado. Cada aserción cita entre corchetes la frase del objetivo que la justifica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const W = process.env.ADR_WORKSPACE;
if (!W) throw new Error('Falta ADR_WORKSPACE');
const { loadModule } = await import(pathToFileURL(`${W}/apps/desktop/test/load.mjs`).href);
// load.mjs resuelve las rutas respecto de sí mismo (apps/desktop/test/).
const load = async file => { try { return await loadModule(file); } catch (error) { return { __error: error }; } };
const notice = await load('../src/main/shell/notice.ts');
const titles = await load('../src/shared/readable-title.ts');
const attention = await load('../src/main/attention.ts');
const alerts = await load('../src/renderer/coordinator/alerts.ts');
const usable = (mod, name) => { assert.equal(mod.__error, undefined, String(mod.__error)); assert.equal(typeof mod[name], 'function', `falta export ${name}`); };

// ---------- gate ----------
const item = (id, fields = {}) => ({ id, projectId: 'p1', projectName: 'Proyecto', nodeId: id, source: 'chat', kind: 'permission', notice: 'interrupt', title: `Sesión ${id}`, ask: 'Bash: npm test', ...fields });
const snap = (items, status = { state: 'connected' }) => ({ revision: 1, status, projects: [], items });
const OFF = { state: 'off', message: 'Host sin conexión' };
const ids = arrivals => arrivals.map(entry => entry.item.id).sort();
const gate = options => { usable(notice, 'createNoticeGate'); return notice.createNoticeGate(options); };

test('gate: constantes por defecto [SETTLE_MS = 20_000; COOLDOWN_MS = 600_000]', () => {
  assert.equal(notice.SETTLE_MS, 20_000);
  assert.equal(notice.COOLDOWN_MS, 600_000);
});

test('gate: se entrega al cumplir el asiento por tick, sin otra foto [settleMs con la misma firma; tick]', () => {
  const g = gate();
  assert.deepEqual(g.observe(snap([item('a')]), 0), []);
  assert.deepEqual(g.tick(19_999), [], '19999 ms: aún no');
  const out = g.tick(20_000);
  assert.deepEqual(ids(out), ['a'], '20000 ms: entrega');
  assert.equal(out[0].replaces, false, 'primera vez de la sesión');
  assert.equal(out[0].item.ask, 'Bash: npm test');
});

test('gate: también se entrega si llega otra foto con el aviso asentado [settleMs con la misma firma]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  const out = [...g.observe(snap([item('a')]), 20_000), ...g.tick(20_000)];
  assert.deepEqual(ids(out), ['a']);
});

test('gate: solo cuentan los interrupt [solo cuentan los notice: interrupt]', () => {
  const g = gate();
  g.observe(snap([item('r', { notice: 'waits', kind: 'review' })]), 0);
  assert.deepEqual([...g.tick(20_000), ...g.tick(10_000_000)], []);
});

test('gate: nextAt da el instante del próximo asiento, o null [nextAt]', () => {
  const g = gate();
  assert.equal(g.nextAt(), null, 'sin nada pendiente');
  g.observe(snap([item('a')]), 1_000);
  assert.equal(g.nextAt(), 21_000);
  g.observe(snap([item('a'), item('b')]), 5_000);
  assert.equal(g.nextAt(), 21_000, 'el más temprano');
  g.tick(21_000);
  assert.equal(g.nextAt(), 25_000);
  g.tick(25_000);
  assert.equal(g.nextAt(), null, 'todo entregado');
});

test('gate: cambiar de firma reinicia el reloj [si cambia la firma, su reloj se reinicia]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  g.observe(snap([item('a', { ask: 'Bash: rm -rf dist' })]), 10_000);
  assert.deepEqual(g.tick(20_000), []);
  assert.deepEqual(g.tick(29_999), []);
  const out = g.tick(30_000);
  assert.deepEqual(ids(out), ['a']);
  assert.equal(out[0].item.ask, 'Bash: rm -rf dist');
  // la firma incluye kind
  const k = gate();
  k.observe(snap([item('a')]), 0);
  k.observe(snap([item('a', { kind: 'question' })]), 10_000);
  assert.deepEqual(k.tick(20_000), []);
  assert.deepEqual(ids(k.tick(30_000)), ['a']);
});

test('gate: desaparecer reinicia el reloj [si desaparece, su reloj se reinicia]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  g.observe(snap([]), 10_000);
  g.observe(snap([item('a')]), 12_000);
  assert.deepEqual(g.tick(20_000), []);
  assert.deepEqual(g.tick(31_999), []);
  assert.deepEqual(ids(g.tick(32_000)), ['a']);
});

test('gate: lo entregado no se repite mientras siga presente [lo entregado no se repite mientras siga presente]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  assert.deepEqual(ids(g.tick(20_000)), ['a']);
  assert.deepEqual(g.observe(snap([item('a')]), 30_000), []);
  assert.deepEqual(g.tick(60_000), []);
  assert.deepEqual(g.observe(snap([item('a')]), 2_000_000), []);
  assert.deepEqual(g.tick(3_000_000), []);
});

test('gate: resuelto y vuelto a pedir dentro de la pausa → replaces [cooldownMs; replaces: true]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  g.tick(20_000);
  g.observe(snap([]), 21_000);
  g.observe(snap([item('a')]), 22_000);
  assert.deepEqual(g.tick(41_999), []);
  const out = g.tick(42_000);
  assert.deepEqual(ids(out), ['a']);
  assert.equal(out[0].replaces, true);
});

test('gate: la pausa es por sesión (nodeId ?? id), no por aviso [la clave de sesión es nodeId ?? id]', () => {
  const g = gate();
  g.observe(snap([item('chat:n1', { nodeId: 'n1' }), item('chat:n2', { nodeId: 'n2' })]), 0);
  const first = g.tick(20_000);
  assert.deepEqual(ids(first), ['chat:n1', 'chat:n2']);
  assert.ok(first.every(entry => entry.replaces === false), 'sesiones distintas no se sustituyen');
  g.observe(snap([]), 30_000);
  // Otro aviso (id distinto) de la misma sesión n1, y uno de una sesión nueva.
  g.observe(snap([item('terminal:n1', { nodeId: 'n1', source: 'terminal' }), item('terminal:n3', { nodeId: 'n3', source: 'terminal' })]), 40_000);
  const second = g.tick(60_000);
  assert.deepEqual(ids(second), ['terminal:n1', 'terminal:n3']);
  assert.equal(second.find(entry => entry.item.id === 'terminal:n1').replaces, true, 'misma sesión n1');
  assert.equal(second.find(entry => entry.item.id === 'terminal:n3').replaces, false, 'sesión nueva');
  // Sin nodeId, la sesión es el id del aviso.
  const h = gate();
  h.observe(snap([item('solo', { nodeId: undefined })]), 0);
  h.tick(20_000);
  h.observe(snap([]), 21_000);
  h.observe(snap([item('solo', { nodeId: undefined, ask: 'otra' })]), 22_000);
  assert.equal(h.tick(42_000)[0]?.replaces, true);
});

test('gate: pasados cooldownMs ya no sustituye [hace menos de cooldownMs]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  g.tick(20_000); // avisó en 20 000
  g.observe(snap([item('a', { ask: 'x' })]), 599_999);
  const near = g.tick(619_999); // hace 599 999 < 600 000 → sustituye
  assert.equal(near.length, 1);
  assert.equal(near[0].replaces, true);
  const g2 = gate();
  g2.observe(snap([item('a')]), 0);
  g2.tick(20_000);
  g2.observe(snap([item('a', { ask: 'x' })]), 600_000);
  const far = g2.tick(620_000); // hace exactamente 600 000: ya no es «menos de»
  assert.equal(far.length, 1);
  assert.equal(far[0].replaces, false);
});

test('gate: opciones settleMs y cooldownMs [createNoticeGate(options?)]', () => {
  const g = gate({ settleMs: 50, cooldownMs: 1_000 });
  g.observe(snap([item('a')]), 0);
  assert.deepEqual(g.tick(49), []);
  assert.equal(g.tick(50)[0]?.replaces, false);
  g.observe(snap([item('a', { ask: 'otra' })]), 100);
  assert.equal(g.nextAt(), 150);
  assert.equal(g.tick(150)[0]?.replaces, true);
  g.observe(snap([item('a', { ask: 'tercera' })]), 2_000);
  assert.equal(g.tick(2_050)[0]?.replaces, false);
});

test('gate: sin conexión no entrega; lo entregado se recuerda; lo pendiente reinicia al reconectar [sin conexión no se entrega nada]', () => {
  const g = gate();
  g.observe(snap([item('a')]), 0);
  g.tick(20_000); // a entregado
  g.observe(snap([item('a'), item('b')]), 21_000); // b pendiente desde 21 000
  assert.deepEqual(g.observe(snap([], OFF), 30_000), []);
  assert.deepEqual(g.tick(41_000), [], 'sin conexión no se entrega aunque b cumpliera el asiento');
  assert.deepEqual(g.tick(100_000), []);
  assert.deepEqual(g.observe(snap([item('a'), item('b')]), 110_000), [], 'al reconectar no se repite a ni b está asentada');
  assert.deepEqual(g.tick(129_999), []);
  assert.deepEqual(ids(g.tick(130_000)), ['b'], 'b se asienta desde la reconexión');
  assert.deepEqual(g.tick(1_000_000), [], 'a nunca se repite');
});

test('gate: arrivals y planNotice siguen como estaban [arrivals y planNotice no cambian]', () => {
  usable(notice, 'arrivals');
  const first = notice.arrivals(null, snap([item('a'), item('r', { notice: 'waits', kind: 'review' })]));
  assert.deepEqual(first.fresh.map(entry => entry.id), ['a'], 'arrivals sigue entregando al instante');
  assert.deepEqual(notice.arrivals(first.seen, snap([item('a')])).fresh, []);
  const loud = { doNotDisturb: false, sound: true };
  assert.deepEqual(notice.planNotice([item('a', { projectName: 'phantom', title: 'Despliegue' })], { focused: false, preferences: loud }), { title: 'phantom · Despliegue', body: 'Permiso: Bash: npm test', silent: false, itemId: 'a' });
});

// ---------- titles ----------
const UUID = '704de060-db10-44ee-adbf-265cbf3b5094';
const rt = (...args) => { usable(titles, 'readableTitle'); return titles.readableTitle(...args); };

test('titles: un título legible se conserva [El título es «tipo id» si…]', () => {
  for (const title of ['Arreglar login', 'Deploy', 'Migración 2026', 'abc-123', `${UUID}x`, 'uuid 704de060']) {
    assert.equal(rt(title, { id: 'n1', kind: 'chat', goal: 'Objetivo' }), title, title);
  }
});

test('titles: tipo id sin goal → nombre genérico por kind [«Sesión sin título», «Terminal sin título» o «Tarea sin título»]', () => {
  const cases = [
    [undefined, {}], ['', {}], ['   ', {}], ['n1', { id: 'n1' }], ['  n1  ', { id: 'n1' }],
    [UUID, {}], [UUID.toUpperCase(), {}], [` ${UUID} `, {}],
    [`phantom/terminal-${UUID}`, {}], [`rama/${UUID}`, {}], [`chat-${UUID}`, {}],
  ];
  for (const [title, extra] of cases) {
    assert.equal(rt(title, { kind: 'chat', ...extra }), 'Sesión sin título', JSON.stringify(title));
    assert.equal(rt(title, { kind: 'terminal', ...extra }), 'Terminal sin título', JSON.stringify(title));
    assert.equal(rt(title, { kind: 'task', ...extra }), 'Tarea sin título', JSON.stringify(title));
  }
});

test('titles: un UUID que no va al final o no va tras / o - no es tipo id [prefijo seguido de / o - y un UUID al final]', () => {
  for (const title of [`${UUID} terminal`, `phantom/${UUID} x`, '704de060-db10-44ee-adbf-265cbf3b509', 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz']) {
    assert.equal(rt(title, { kind: 'chat' }), title, title);
  }
});

test('titles: tipo id con goal → goal, cortado a 80 [devuelve goal (cortado a 80 caracteres)]', () => {
  assert.equal(rt(UUID, { kind: 'task', goal: 'Corregir la suma' }), 'Corregir la suma');
  assert.equal(rt('t1', { id: 't1', kind: 'terminal', goal: 'Desplegar staging' }), 'Desplegar staging');
  const long = 'Objetivo muy largo '.repeat(10);
  const out = rt('', { kind: 'task', goal: long });
  assert.ok(out.length <= 80, `largo ${out.length}`);
  assert.ok(out.startsWith(long.slice(0, 79)), out);
});

const chatNode = (id, title) => ({ id, title, type: 'terminal', data: { chat: { provider: 'claude' } } });
const ptyNode = (id, title) => ({ id, title, type: 'terminal', data: { sessionId: `pty-${id}` } });
const pendingChat = { running: true, messages: [{ role: 'assistant', parts: [{ type: 'permission', id: 'r1', tool: 'Edit', detail: 'a.ts', status: 'pending' }] }] };

test('titles: deriveAttention aplica readableTitle a conversaciones y terminales [deriveAttention lo aplica]', () => {
  usable(attention, 'deriveAttention');
  const state = { workspaces: [{ id: 'w', name: 'Alfa', nodes: [chatNode('c1', 'c1'), chatNode('c2', `phantom/chat-${UUID}`), chatNode('c3', 'Login'), ptyNode('t1', UUID), ptyNode('t2', 'Deploy')] }] };
  const terminals = new Map([['w', [
    { id: 'pty-t1', nodeId: 't1', status: 'running', permission: { tool: 'Bash', detail: 'ls' } },
    { id: 'pty-t2', nodeId: 't2', status: 'running', permission: { tool: 'Bash', detail: 'ls' } },
  ]]]);
  const chats = new Map(['c1', 'c2', 'c3'].map(id => [id, pendingChat]));
  const items = attention.deriveAttention({ state, terminals, chats, feed: { items: [] } });
  const title = id => items.find(entry => entry.id === id)?.title;
  assert.equal(title('chat:c1'), 'Sesión sin título');
  assert.equal(title('chat:c2'), 'Sesión sin título');
  assert.equal(title('chat:c3'), 'Login');
  assert.equal(title('terminal:t1'), 'Terminal sin título');
  assert.equal(title('terminal:t2'), 'Deploy');
});

test('titles: deriveAttention aplica readableTitle al feed [deriveAttention lo aplica a … feed]', () => {
  usable(attention, 'deriveAttention');
  const state = { workspaces: [{ id: 'a', name: 'Alfa', nodes: [] }, { id: 'b', name: 'Beta', nodes: [] }] };
  const feed = { items: [
    { id: 'f1', workspaceId: 'a', title: UUID, entityId: 'task_1', reason: 'x', at: '2026-12-06T00:00:00.000Z' },
    { id: 'f2', workspaceId: 'b', title: 'Integrar login', entityId: 'task_2', reason: 'y', at: '2026-12-06T00:00:00.000Z' },
  ] };
  const items = attention.deriveAttention({ state, terminals: new Map(), chats: new Map(), feed });
  assert.equal(items.find(entry => entry.id === 'feed:a')?.title, 'Tarea sin título');
  assert.equal(items.find(entry => entry.id === 'feed:b')?.title, 'Integrar login');
});

// ---------- alerts ----------
const aItem = (id, fields = {}) => ({ id, projectId: 'p2', projectName: 'Otro', nodeId: id, source: 'terminal', kind: 'permission', notice: 'interrupt', title: id, ask: 'pide', ...fields });
const alertsOf = (items, coordinator = null) => { usable(alerts, 'attentionAlerts'); return alerts.attentionAlerts({ revision: 1, status: { state: 'connected' }, projects: [], items }, coordinator, { activeProjectId: 'p1', liveIds: new Set(), now: Date.parse('2026-12-07T12:00:00.000Z') }); };
const xid = id => `x-${id}`;

test('alerts: interrupt gana a waits, conservando la posición del primero de la sesión [gana interrupt sobre waits; conserva la posición]', () => {
  const out = alertsOf([
    aItem('feed:s', { nodeId: 's', notice: 'waits', kind: 'review', at: '2026-12-07T11:59:00.000Z' }),
    aItem('b', {}),
    aItem('terminal:s', { nodeId: 's', at: '2026-12-07T10:00:00.000Z' }),
  ]);
  assert.deepEqual(out.map(alert => alert.id), [xid('terminal:s'), xid('b')]);
  assert.deepEqual(out.map(alert => alert.sessionId), ['s', 'b']);
});

test('alerts: con el mismo notice gana el at más reciente [después, el at más reciente]', () => {
  const out = alertsOf([
    aItem('c', {}),
    aItem('one', { nodeId: 's', at: '2026-12-07T10:00:00.000Z' }),
    aItem('two', { nodeId: 's', at: '2026-12-07T11:00:00.000Z' }),
    aItem('three', { nodeId: 's', at: '2026-12-07T10:30:00.000Z' }),
  ]);
  assert.deepEqual(out.map(alert => alert.id), [xid('c'), xid('two')]);
});

test('alerts: empate → el primero de la entrada [después, el primero de la entrada]', () => {
  const at = '2026-12-07T10:00:00.000Z';
  const out = alertsOf([aItem('p', { nodeId: 's', at }), aItem('q', { nodeId: 's', at }), aItem('r', { nodeId: 's', notice: 'waits', at: '2026-12-07T11:00:00.000Z' })]);
  assert.deepEqual(out.map(alert => alert.id), [xid('p')]);
});

test('alerts: sesión = nodeId ?? id; sesiones distintas no se mezclan [como mucho un aviso por sessionId]', () => {
  const out = alertsOf([aItem('u', { nodeId: undefined }), aItem('v', { nodeId: 'n1' }), aItem('w', { nodeId: 'n2' })]);
  assert.deepEqual(out.map(alert => alert.id), [xid('u'), xid('v'), xid('w')]);
});

test('alerts: el aviso del coordinador no cambia y va primero; sin campos nuevos [el aviso propio del coordinador no cambia; no se añaden campos]', () => {
  const coordinator = { revision: 1, phase: 'running', projectId: 'p1', compactions: 0, chat: { provider: 'claude', queue: [], running: true, messages: [{ role: 'assistant', parts: [{ type: 'permission', id: 'r9', tool: 'Bash', detail: 'git push', status: 'pending' }] }] } };
  const items = [aItem('a1', { nodeId: 's', notice: 'waits', at: '2026-12-07T11:00:00.000Z' }), aItem('a2', { nodeId: 's', at: '2026-12-07T10:00:00.000Z', provider: 'claude', source: 'chat' })];
  const out = alertsOf(items, coordinator);
  const base = alertsOf([], coordinator);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], base[0], 'el del coordinador, idéntico');
  const allowed = new Set(['id', 'notice', 'sessionId', 'project', 'title', 'status', 'word', 'ask', 'action', 'icon', 'agent', 'at', 'choices']);
  for (const alert of out) for (const key of Object.keys(alert)) assert.ok(allowed.has(key), `campo nuevo ${key}`);
  assert.equal(out[1].id, xid('a2'));
});
