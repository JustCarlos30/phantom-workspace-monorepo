import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { loadModule, until } from './load.mjs';

const { AgentBrowserBridge } = await loadModule('../src/main/agent-browser.ts');
const { parseRequest, Registration, pageScript, saveCapture, LIMITS } = await loadModule('../src/main/agent-browser-protocol.ts');
const { wakeView, AGENT_LIVE_CAP, AGENT_PANELS_PER_SESSION } = await loadModule('../src/shared/agent-browser.ts');

/** El cliente de la sesión, como `createBrowserClient` del host: lee el descriptor y envía una línea por conexión. */
function client(dataDir, identity) {
  const send = line => new Promise((resolve, reject) => {
    const { socketPath } = JSON.parse(fs.readFileSync(path.join(dataDir, 'agent-browser.json'), 'utf8'));
    const socket = net.createConnection(socketPath);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('error', reject);
    socket.on('connect', () => socket.write(line));
    socket.on('data', chunk => { buffer += chunk; });
    socket.on('close', () => { try { resolve(JSON.parse(buffer)); } catch { reject(new Error(`Respuesta cortada: ${buffer}`)); } });
  });
  const invoke = async (command, payload = {}, extra = {}) => {
    const response = await send(`${JSON.stringify({ command, payload, ...identity, ...extra })}\n`);
    if (response.error) throw new Error(response.error);
    return response.result;
  };
  return { invoke, send };
}

/** Host de mentira: una terminal viva con su credencial en disco, y los nodos del proyecto en memoria. */
async function setup(t, { running = true } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phantom-agent-browser-'));
  const workspaceId = randomUUID(), sessionId = randomUUID(), ownerId = randomUUID(), token = 'a'.repeat(64);
  fs.mkdirSync(path.join(dataDir, 'browser-terminals'), { mode: 0o700 });
  const credential = path.join(dataDir, 'browser-terminals', `${sessionId}.json`);
  fs.writeFileSync(credential, JSON.stringify({ token, workspaceId, nodeId: ownerId }), { mode: 0o600 });
  const nodes = [{ id: ownerId, type: 'terminal', title: 'Sesión', x: 100, y: 200, width: 600, height: 640, data: { spaceId: 'espacio-1' } }];
  const state = { project: { id: workspaceId }, running, chatActive: false, calls: [] };
  const host = {
    project: () => state.project,
    async request(method, payload) {
      state.calls.push(method);
      if (method === 'terminal.list') return [{ id: sessionId, nodeId: ownerId, status: state.running ? 'running' : 'exited' }];
      if (method === 'chat.browser.active') return { active: state.chatActive };
      if (method === 'state.get') return { workspaces: [{ id: workspaceId, nodes }] };
      if (method === 'node.create') { const node = { id: randomUUID(), type: payload.type, title: payload.title, x: payload.x, y: payload.y, width: payload.width, height: payload.height, data: payload.data }; nodes.push(node); return node; }
      if (method === 'node.update') { const node = nodes.find(item => item.id === payload.id); Object.assign(node, payload.patch); return node; }
      throw new Error(`RPC inesperado: ${method}`);
    },
  };
  const opened = [], operations = [];
  const pages = {
    async open(id, url) { opened.push({ id, url }); return { id, available: true, url, title: 'Página de prueba', loading: false }; },
    status: id => ({ id, available: opened.some(item => item.id === id), url: opened.findLast(item => item.id === id)?.url }),
    async read(id, selector) { operations.push(['read', id, selector]); return { id, title: 'Página de prueba', text: 'hola' }; },
    async click(id, selector) { operations.push(['click', id, selector]); return { id, clicked: true }; },
    async fill(id, selector, value) { operations.push(['fill', id, selector, value]); return { id, filled: true }; },
    async screenshot() { return Buffer.from('\x89PNG de mentira'); },
    console: id => ({ id, messages: [{ seq: 1, level: 'error', message: 'falló' }], retained: 100, lastSeq: 1 }),
  };
  const site = createServer((_request, response) => response.writeHead(200).end('ok'));
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  const bridge = new AgentBrowserBridge({ dataDir, host, pages });
  await bridge.start();
  t.after(async () => { await bridge.close(); await new Promise(resolve => site.close(resolve)); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const identity = { token, sessionId, workspaceId };
  return { dataDir, workspaceId, sessionId, ownerId, token, credential, nodes, state, pages, opened, operations, bridge, identity, url: `http://127.0.0.1:${site.address().port}/`, agent: client(dataDir, identity) };
}

test('la petición se valida entera: comandos, campos, direcciones y selectores', () => {
  const base = { token: 't', sessionId: randomUUID(), workspaceId: randomUUID() };
  const parse = (command, payload) => parseRequest({ ...base, command, payload });
  assert.equal(parse('open', { url: 'http://localhost:3000/' }).key, 'preview');
  assert.equal(parse('read', { key: 'docs', selector: 'h1' }).key, 'docs');
  assert.throws(() => parse('eval', {}), /Comando browser no permitido/);
  assert.throws(() => parse('__proto__', {}), /Comando browser no permitido/);
  assert.throws(() => parse('screenshot', { path: '/tmp/x.png' }), /Opciones browser no válidas/);
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hola', 'about:blank', 'http://user:clave@localhost/', 'http://local host/', 'chrome://settings'])
    assert.throws(() => parse('open', { url }), /URL|HTTP/, url);
  assert.throws(() => parse('open', { url: 'http://localhost/', timeoutMs: 5 }), /timeoutMs/);
  assert.throws(() => parse('click', {}), /Selector CSS no válido/);
  assert.throws(() => parse('fill', { selector: 'input' }), /Valor de input no válido/);
  assert.throws(() => parse('read', { key: '../otro' }), /key no válida/);
  assert.throws(() => parseRequest({ ...base, sessionId: '../../etc/passwd', command: 'status', payload: {} }), /ID de sesión/);
  assert.throws(() => parseRequest({ ...base, token: undefined, command: 'status', payload: {} }), /no autorizado/);
});

test('el script de la página lleva el selector y el valor como datos, nunca como código', () => {
  const script = pageScript('fill', { selector: '"]);alert(1);//', value: '`${document.cookie}`' });
  assert.ok(script.endsWith(`(${JSON.stringify({ command: 'fill', selector: '"]);alert(1);//', value: '`${document.cookie}`' })})`));
  /* Es una expresión válida, y con un DOM mínimo hace lo que dice: lee el texto y no evalúa el selector. */
  assert.doesNotThrow(() => new Function(`return () => ${script}`));
  const seen = [];
  const body = { innerText: 'hola', matches: () => false, querySelectorAll: () => [{ tagName: 'INPUT', id: 'clave', type: 'password', value: 'secreto', getAttribute: () => 'Clave', innerText: '' }] };
  const document = { title: 'Título', body, querySelectorAll: selector => { seen.push(selector); return [body]; } };
  const run = (command, payload) => new Function('document', 'location', `return ${pageScript(command, payload)}`)(document, { href: 'http://localhost/' });
  assert.deepEqual(run('read', {}), { url: 'http://localhost/', title: 'Título', text: 'hola', controls: [{ tag: 'input', id: 'clave', name: 'Clave', text: '', value: '[redacted]' }], truncated: false });
  assert.equal(run('read', { selector: 'main");alert(1);("' }).text, 'hola');
  assert.deepEqual(seen, ['main");alert(1);("']);
  /* Un fallo dentro de la página vuelve como dato. */
  assert.match(run('click', { selector: 'a' }).agentError, /HTMLElement/);
});

test('un agente abre una página: nace un nodo navegador con su dueña, junto a ella, y se reutiliza por clave', async t => {
  const f = await setup(t);
  const context = await f.agent.invoke('context');
  assert.deepEqual({ available: context.available, app: context.app, panels: context.panels }, { available: true, app: 'phantom-desktop', panels: [] });
  const first = await f.agent.invoke('open', { url: f.url });
  assert.deepEqual({ ready: first.ready, reused: first.reused, key: first.key, url: first.url }, { ready: true, reused: false, key: 'preview', url: f.url });
  const node = f.nodes.find(item => item.type === 'browser');
  assert.deepEqual(node.data, { url: f.url, agentTerminal: f.sessionId, agentKey: 'preview', owner: f.ownerId, spaceId: 'espacio-1' });
  assert.deepEqual({ x: node.x, y: node.y }, { x: 100 + 600 + 64, y: 200 });
  assert.deepEqual(f.opened, [{ id: node.id, url: f.url }]);
  const again = await f.agent.invoke('preview', { url: `${f.url}otra` });
  assert.equal(again.reused, true);
  assert.equal(f.nodes.filter(item => item.type === 'browser').length, 1);
  /* Otra clave, otra vista: debajo, sin pisar la primera. */
  await f.agent.invoke('open', { url: f.url, key: 'docs' });
  const second = f.nodes.find(item => item.data?.agentKey === 'docs');
  assert.deepEqual({ x: second.x, y: second.y }, { x: 100 + 600 + 64, y: 200 + 560 + 32 });
  /* El nodo toma el título de su página. */
  assert.equal(node.title, 'Página de prueba');
  assert.deepEqual((await f.agent.invoke('context')).panels.map(panel => panel.key), ['preview', 'docs']);
});

test('leer, pulsar, rellenar, consola y captura van a la página de esa vista; la captura queda en la carpeta privada del host', async t => {
  const f = await setup(t);
  await assert.rejects(f.agent.invoke('read'), /Sin panel para terminal\/key: ejecuta preview primero/);
  const { id } = await f.agent.invoke('open', { url: f.url });
  assert.equal((await f.agent.invoke('read', { selector: 'h1' })).text, 'hola');
  assert.deepEqual(await f.agent.invoke('click', { selector: '#enviar' }), { id, clicked: true });
  assert.deepEqual(await f.agent.invoke('fill', { selector: 'input', value: 'texto' }), { id, filled: true });
  assert.deepEqual(f.operations, [['read', id, 'h1'], ['click', id, '#enviar'], ['fill', id, 'input', 'texto']]);
  assert.equal((await f.agent.invoke('console')).messages[0].message, 'falló');
  assert.equal((await f.agent.invoke('status')).available, true);
  const capture = await f.agent.invoke('screenshot');
  assert.equal(path.dirname(capture.path), path.join(fs.realpathSync(f.dataDir), 'browser-artifacts', f.workspaceId));
  assert.match(path.basename(capture.path), /^[0-9a-f-]{36}\.png$/);
  assert.equal(fs.statSync(capture.path).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(capture.path)).mode & 0o777, 0o700);
  assert.deepEqual({ bytes: capture.bytes, mimeType: capture.mimeType, id: capture.id }, { bytes: fs.statSync(capture.path).size, mimeType: 'image/png', id });
});

test('las capturas se acotan: como mucho 16 por proyecto y nunca fuera de la carpeta', t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phantom-agent-captures-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const workspaceId = randomUUID();
  for (let index = 0; index < LIMITS.captures + 3; index += 1) saveCapture(dataDir, workspaceId, Buffer.from(`png-${index}`));
  assert.equal(fs.readdirSync(path.join(dataDir, 'browser-artifacts', workspaceId)).length, LIMITS.captures);
  assert.throws(() => saveCapture(dataDir, '../fuera', Buffer.from('x')), /ID de sesión/);
  assert.throws(() => saveCapture(dataDir, workspaceId, Buffer.alloc(0)), /Captura vacía/);
  /* Una carpeta de capturas sustituida por un enlace no se sigue. */
  const other = randomUUID(), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'phantom-agent-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.symlinkSync(outside, path.join(dataDir, 'browser-artifacts', other));
  assert.throws(() => saveCapture(dataDir, other, Buffer.from('x')), /no autorizada/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('sin credencial válida, sesión viva y proyecto abierto no hay acceso, y se comprueba en cada petición', async t => {
  const f = await setup(t);
  await f.agent.invoke('open', { url: f.url });
  await assert.rejects(f.agent.invoke('read', {}, { token: 'b'.repeat(64) }), /Acceso browser no autorizado/);
  await assert.rejects(f.agent.invoke('read', {}, { workspaceId: randomUUID() }), /Acceso browser no autorizado/);
  await assert.rejects(f.agent.invoke('read', {}, { sessionId: randomUUID() }), /Acceso browser no autorizado/);
  /* La sesión terminó: su PTY ya no corre y no hay turno de conversación. */
  f.state.running = false;
  await assert.rejects(f.agent.invoke('read'), /Terminal browser no activa/);
  /* Una conversación con el turno en marcha también vale. */
  f.state.chatActive = true;
  assert.equal((await f.agent.invoke('read')).text, 'hola');
  f.state.running = true; f.state.chatActive = false;
  /* La app tiene abierto otro proyecto: sus vistas no están en este lienzo. */
  f.state.project = { id: randomUUID() };
  await assert.rejects(f.agent.invoke('read'), /proyecto de la sesión esté abierto/);
  f.state.project = null;
  await assert.rejects(f.agent.invoke('open', { url: f.url }), /proyecto de la sesión esté abierto/);
  f.state.project = { id: f.workspaceId };
  /* Una credencial legible por otros no se acepta; borrada por el host (sesión cerrada), tampoco. */
  fs.chmodSync(f.credential, 0o644);
  await assert.rejects(f.agent.invoke('read'), /Acceso browser no autorizado/);
  fs.rmSync(f.credential);
  await assert.rejects(f.agent.invoke('status'), /Acceso browser no autorizado/);
  assert.equal(f.operations.length, 1);
});

test('el servidor acepta una petición por conexión y rechaza lo que no sea una petición válida', async t => {
  const f = await setup(t);
  assert.match((await f.agent.send('esto no es JSON\n')).error, /JSON/);
  assert.match((await f.agent.send(`${JSON.stringify({ command: 'context', payload: {}, ...f.identity })}\n{"otra":1}\n`)).error, /Una petición por conexión/);
  assert.match((await f.agent.send(`${JSON.stringify({ command: 'status', payload: [], ...f.identity })}\n`)).error, /Opciones browser no válidas/);
  /* Una línea que no acaba nunca se corta al pasar el tope. */
  await assert.rejects(f.agent.send('x'.repeat(LIMITS.request + 10)), /Respuesta cortada/);
  assert.equal(fs.statSync(JSON.parse(fs.readFileSync(path.join(f.dataDir, 'agent-browser.json'), 'utf8')).socketPath).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.join(f.dataDir, 'agent-browser.json')).mode & 0o777, 0o600);
});

test('una sesión no solapa operaciones y no pasa de ocho vistas', async t => {
  const f = await setup(t);
  let release;
  f.pages.read = () => new Promise(resolve => { release = () => resolve({ text: 'lento' }); });
  await f.agent.invoke('open', { url: f.url });
  const slow = f.agent.invoke('read');
  await until(() => release !== undefined);
  await assert.rejects(f.agent.invoke('click', { selector: 'a' }), /ya tiene una operación browser en curso/);
  release();
  assert.equal((await slow).text, 'lento');
  for (let index = 1; index < AGENT_PANELS_PER_SESSION; index += 1) await f.agent.invoke('open', { url: f.url, key: `vista-${index}` });
  await assert.rejects(f.agent.invoke('open', { url: f.url, key: 'una-mas' }), /Límite de paneles browser por terminal/);
});

test('una vista cerrada o heredada de otra sesión del mismo nodo se reabre para quien la pide', async t => {
  const f = await setup(t);
  /* La dejó una sesión anterior del mismo nodo (otro arranque del host) y Carlos la cerró. */
  f.nodes.push({ id: randomUUID(), type: 'browser', title: 'Vista · preview', x: 0, y: 0, width: 720, height: 560, data: { url: 'http://localhost:1/', agentTerminal: randomUUID(), agentKey: 'preview', owner: f.ownerId, hidden: true, otro: 'se conserva' } });
  const result = await f.agent.invoke('open', { url: f.url });
  assert.equal(result.reused, true);
  const [node] = f.nodes.filter(item => item.type === 'browser');
  assert.deepEqual(node.data, { url: 'http://localhost:1/', agentTerminal: f.sessionId, agentKey: 'preview', owner: f.ownerId, otro: 'se conserva' });
  assert.equal(f.nodes.filter(item => item.type === 'browser').length, 1);
});

test('abrir espera a que la dirección conteste y falla con el plazo si no hay servidor', async t => {
  const f = await setup(t);
  await assert.rejects(f.agent.invoke('open', { url: 'http://127.0.0.1:9/', timeoutMs: 300 }), /HTTP readiness timeout \(300ms\)/);
  assert.equal(f.nodes.filter(item => item.type === 'browser').length, 0);
  assert.deepEqual(f.opened, []);
});

test('convivencia: la app se registra sin perder el descriptor de la otra, cede si la otra escribe y vuelve cuando se va', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phantom-agent-registro-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const file = path.join(dataDir, 'agent-browser.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const other = { socketPath: '/tmp/phantom-browser-anterior/rpc.sock', instanceId: randomUUID(), version: 1 };
  /* Como escribe la app anterior: temporal privado y rename. */
  const otherWrites = descriptor => { const temporary = `${file}.${descriptor.instanceId}`; fs.writeFileSync(temporary, JSON.stringify(descriptor), { mode: 0o600 }); fs.renameSync(temporary, file); };
  otherWrites(other);
  const states = [];
  const registration = new Registration(dataDir, '/tmp/phantom-browser-nueva/rpc.sock', registered => states.push(registered));
  registration.register();
  assert.equal(read().instanceId, registration.instanceId);
  assert.equal(read().app, 'phantom-desktop');
  assert.equal(registration.registered(), true);
  /* La otra app arranca después y se registra: no se le pisa. */
  const later = { ...other, instanceId: randomUUID() };
  otherWrites(later);
  await until(() => states.at(-1) === false);
  assert.equal(read().instanceId, later.instanceId);
  assert.equal(registration.registered(), false);
  /* La otra app cierra y borra su descriptor: esta vuelve a ser el navegador. */
  fs.unlinkSync(file);
  await until(() => read()?.instanceId === registration.instanceId);
  assert.equal(states.at(-1), true);
  /* Al cerrar no queda descriptor (la otra ya no está). */
  registration.release();
  assert.equal(read(), null);

  /* Con la otra registrada antes y viva: al cerrar, su descriptor vuelve tal cual. */
  otherWrites(other);
  const second = new Registration(dataDir, '/tmp/phantom-browser-nueva/rpc.sock');
  second.register();
  assert.equal(read().instanceId, second.instanceId);
  second.release();
  assert.deepEqual(read(), other);
  /* Si al cerrar el descriptor ya es de otra, no se toca. */
  const third = new Registration(dataDir, '/tmp/phantom-browser-nueva/rpc.sock');
  third.register();
  otherWrites(later);
  third.release();
  assert.deepEqual(read(), later);
});

test('al cerrar, el puente retira su descriptor y su socket; sin carpeta del host no arranca ni la crea', async t => {
  const f = await setup(t);
  const { socketPath } = JSON.parse(fs.readFileSync(path.join(f.dataDir, 'agent-browser.json'), 'utf8'));
  assert.equal(f.bridge.registered(), true);
  await f.bridge.close();
  assert.equal(fs.existsSync(path.join(f.dataDir, 'agent-browser.json')), false);
  assert.equal(fs.existsSync(path.dirname(socketPath)), false);
  const missing = path.join(os.tmpdir(), `phantom-no-existe-${randomUUID()}`);
  await assert.rejects(new AgentBrowserBridge({ dataDir: missing, host: {}, pages: {} }).start());
  assert.equal(fs.existsSync(missing), false);
});

test('vistas vivas: la usada pasa al frente y al superar el tope se duerme la más antigua', async () => {
  assert.deepEqual(wakeView([], 'a'), { order: ['a'], asleep: [] });
  assert.deepEqual(wakeView(['a', 'b', 'c'], 'c'), { order: ['c', 'a', 'b'], asleep: [] });
  assert.deepEqual(wakeView(['d', 'c', 'b', 'a'], 'e'), { order: ['e', 'd', 'c', 'b'], asleep: ['a'] });
  assert.deepEqual(wakeView(['b', 'a'], 'c', 2), { order: ['c', 'b'], asleep: ['a'] });
  /* El tope es el del sistema de diseño. */
  const { LIVE_VIEW_CAP } = await loadModule('../../../packages/ui/src/patterns/canvas/objects.ts');
  assert.equal(AGENT_LIVE_CAP, LIVE_VIEW_CAP);
});

test('el nodo del host de una vista de agente llega al lienzo con su dueña y su clave', async () => {
  const { fromHostNode, hostUpdate } = await loadModule('../src/main/canvas-objects.ts');
  const node = { id: 'n1', type: 'browser', title: 'Vista · docs', x: 10, y: 20, width: 720, height: 560, data: { url: 'http://localhost:3000/', agentTerminal: 'sesion-1', agentKey: 'docs', owner: 'nodo-sesion' } };
  assert.deepEqual(fromHostNode(node), { id: 'n1', x: 10, y: 20, width: 720, height: 560, kind: 'browser', title: 'Vista · docs', url: 'http://localhost:3000/', owner: 'nodo-sesion', agent: { session: 'sesion-1', key: 'docs' } });
  /* Un navegador de una persona no gana campos. */
  assert.deepEqual(Object.keys(fromHostNode({ ...node, data: { url: 'https://example.com/' } })).sort(), ['height', 'id', 'kind', 'title', 'url', 'width', 'x', 'y']);
  /* Guardar la dirección a la que navegó conserva de quién es la vista. */
  assert.deepEqual(hostUpdate(node, { url: 'http://localhost:3000/otra' }, 'ahora').patch, { data: { ...node.data, url: 'http://localhost:3000/otra' } });
});
