import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule } from './load.mjs';
const { EnvBridge } = await loadModule('../src/main/env.ts');
const { HostRpc } = await loadModule('../src/main/host-rpc.ts');
const { toEnvSnapshot } = await loadModule('../src/renderer/data/environment.ts');

const tienda = { id: 'tienda', name: 'tienda-web', path: '/p/tienda', branch: 'main' };
const sites = {
  projects: [
    { workspaceId: 'tienda', name: 'tienda-web', root: '/p/tienda', compose: true, composeFile: '/p/tienda/compose.yaml', services: [
      { name: 'web', status: 'running', urls: ['http://127.0.0.1:8080/', 'javascript:alert(1)'], containers: ['a1'], profiles: [] },
      { name: 'db', status: 'not created', urls: [], containers: [], profiles: ['datos'] },
    ] },
    { workspaceId: 'blog', name: 'blog', root: '/p/blog', compose: true, services: [{ name: 'sitio', status: 'exited', urls: [], containers: ['b1'], profiles: [] }] },
    { workspaceId: 'notas', name: 'notas', root: '/p/notas', compose: false, services: [] },
    { workspaceId: 'roto', name: 'roto', error: 'Cannot connect to the Docker daemon\u001b[0m', services: [] },
  ],
};
const ports = { items: [
  { id: 'managed:1', title: 'Puerto 5173', url: 'http://127.0.0.1:5173/', port: 5173, source: 'managed', status: 'running', health: 'healthy' },
  { id: 'pinned:1', title: 'Mal', url: 'file:///etc/passwd', source: 'pinned', status: 'x' },
  { id: 'raro', source: 'desconocida' },
], dockerAvailable: false, dockerReason: 'Docker no respondió.', observedAt: 'x' };

/** Host de mentira: apunta cada petición y contesta lo que diga la tabla. */
function fakeHost(table = {}) {
  const calls = [];
  const replies = { 'docker.list': () => sites, 'services.list': () => ports, 'docker.logs': () => ({ text: 'uno\n\u001b[31mdos\u001b[0m\n' }), 'docker.action': () => ({ status: 'requested' }), ...table };
  return { calls, request: async (method, payload, timeoutMs) => { calls.push({ method, payload, timeoutMs }); const reply = replies[method]; if (!reply) throw new Error(`Método desconocido: ${method}`); return reply(payload); } };
}

test('lee los servicios de todos los proyectos y los puertos del abierto, y descarta lo que no es una dirección web', async () => {
  const host = fakeHost(), env = new EnvBridge(host, () => tienda);
  const document = await env.list();
  assert.deepEqual(host.calls.map(call => [call.method, call.payload]), [['docker.list', { scope: 'sites' }], ['services.list', { workspaceId: 'tienda', probe: true }]]);
  assert.equal(document.currentId, 'tienda');
  assert.deepEqual(document.projects.map(project => project.id), ['tienda', 'blog', 'notas', 'roto']);
  assert.deepEqual(document.projects[0].services[0], { name: 'web', status: 'running', urls: ['http://127.0.0.1:8080/'], containers: 1, profiles: [] });
  assert.deepEqual(document.projects[3], { id: 'roto', name: 'roto', root: '', compose: true, error: 'Cannot connect to the Docker daemon', services: [] });
  assert.deepEqual(document.ports, [{ id: 'managed:1', title: 'Puerto 5173', url: 'http://127.0.0.1:5173/', port: 5173, source: 'managed', health: 'healthy' }]);
  assert.equal(document.portsNote, 'Docker no respondió.');

  const snapshot = toEnvSnapshot(document);
  assert.deepEqual(snapshot.projects.map(project => project.current), [true, false, false, false]);
  assert.deepEqual(snapshot.projects[0].services.map(service => service.state), ['running', 'missing']);
  assert.equal(snapshot.projects[1].services[0].state, 'stopped');
});

test('si los puertos fallan, los servicios se leen igual y se dice el motivo', async () => {
  const env = new EnvBridge(fakeHost({ 'services.list': () => { throw new Error('boom'); } }), () => tienda);
  const document = await env.list();
  assert.equal(document.projects.length, 4);
  assert.deepEqual(document.ports, []);
  assert.match(document.portsNote, /No se pudieron leer los puertos: boom/);
});

test('sin proyecto abierto no pide puertos; si Docker falla entero, la lectura falla con su motivo', async () => {
  const host = fakeHost(), env = new EnvBridge(host, () => null);
  assert.equal((await env.list()).currentId, null);
  assert.deepEqual(host.calls.map(call => call.method), ['docker.list']);
  await assert.rejects(new EnvBridge(fakeHost({ 'docker.list': () => { throw new Error('Host sin conexión'); } }), () => tienda).list(), /Host sin conexión/);
  await assert.rejects(new EnvBridge(fakeHost({ 'docker.list': () => ({ nada: true }) }), () => tienda).list());
});

test('iniciar y detener: en el proyecto abierto va directo; en otro proyecto exige confirmación', async () => {
  const host = fakeHost(), env = new EnvBridge(host, () => tienda);
  await env.list(); host.calls.length = 0;
  await env.action('tienda', 'web', 'stop', false);
  assert.deepEqual(host.calls[0].payload, { scope: 'sites', workspaceId: 'tienda', service: 'web', action: 'stop' });
  assert.ok(host.calls[0].timeoutMs > 120_000, 'espera más que el corte del host a Docker');
  await assert.rejects(env.action('blog', 'sitio', 'start', false), /otro proyecto/);
  await assert.rejects(env.action('blog', 'sitio', 'start', 'true'), /otro proyecto/);
  assert.equal(host.calls.length, 1, 'sin confirmación no se pide nada al host');
  await env.action('blog', 'sitio', 'start', true);
  assert.deepEqual(host.calls[1].payload, { scope: 'sites', workspaceId: 'blog', service: 'sitio', action: 'start' });
});

test('solo se actúa sobre lo que el host listó, con acciones conocidas y nombres válidos', async () => {
  const host = fakeHost(), env = new EnvBridge(host, () => tienda);
  await assert.rejects(env.action('tienda', 'web', 'stop', true), /actualiza el entorno/, 'antes de leer no hay nada conocido');
  await env.list(); host.calls.length = 0;
  await assert.rejects(env.action('otro', 'web', 'stop', true), /no listó ese proyecto/);
  await assert.rejects(env.action('tienda', 'cache', 'stop', true), /no tiene ese servicio/);
  await assert.rejects(env.action('tienda', '--volumes', 'stop', true), /Servicio inválido/);
  await assert.rejects(env.action('tienda', 'web', 'rm', true));
  await assert.rejects(env.action('tienda', 'web', 'down', true));
  await assert.rejects(env.logs('../x', 'web'));
  assert.equal(host.calls.length, 0);
});

test('el error del host al actuar llega tal cual y no se reintenta', async () => {
  const host = fakeHost({ 'docker.action': () => { throw new Error('port is already allocated'); } }), env = new EnvBridge(host, () => tienda);
  await env.list(); host.calls.length = 0;
  await assert.rejects(env.action('tienda', 'db', 'start', false), /port is already allocated/);
  assert.equal(host.calls.length, 1);
});

test('el registro llega sin secuencias de terminal', async () => {
  const host = fakeHost(), env = new EnvBridge(host, () => tienda);
  await env.list();
  assert.equal(await env.logs('tienda', 'web'), 'uno\ndos\n');
  assert.deepEqual(host.calls.at(-1).payload, { scope: 'sites', workspaceId: 'tienda', service: 'web' });
});

test('socket real: el puente habla el protocolo del host y respeta el tiempo de espera que pide', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-env-')), socketPath = path.join(home, 'host.sock');
  const seen = [], peers = new Set();
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); seen.push(message.method);
        if (message.method === 'docker.list') socket.write(`${JSON.stringify({ id: message.id, result: sites })}\n`);
        else if (message.method === 'services.list') socket.write(`${JSON.stringify({ id: message.id, error: { message: 'Proyecto no encontrado' } })}\n`);
        /* `lento` no contesta nunca. */
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const rpc = new HostRpc(socketPath, () => {}, () => {});
  t.after(async () => { rpc.close(); for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true }); });
  const document = await new EnvBridge(rpc, () => tienda).list();
  assert.equal(document.projects.length, 4);
  assert.match(document.portsNote, /Proyecto no encontrado/);
  assert.deepEqual(seen.sort(), ['docker.list', 'services.list']);
  await assert.rejects(rpc.request('lento', {}, 40), /no confirmó/);
});
