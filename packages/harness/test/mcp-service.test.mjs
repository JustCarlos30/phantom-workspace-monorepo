import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mcpService, serviceUnit, serviceName } from '../src/mcp-service.mjs';

async function fixture(t) {
  const base = await mkdtemp(path.join(tmpdir(), 'phantom-service-')), home = path.join(base, 'home'), data = path.join(base, 'state');
  await mkdir(home); t.after(() => rm(base, { recursive: true, force: true }));
  const calls = [], systemctl = async args => { calls.push(args.join(' ')); return { code: args[0] === 'is-active' ? 3 : 0, stdout: args[0] === 'is-active' ? 'inactive' : '' }; };
  return { base, home, data, calls, options: { data, home, env: {}, platform: 'linux', systemctl, port: 47999, node: '/usr/bin/node', cli: '/opt/phantom/bin/phantom.mjs' } };
}

test('la unidad lanza el servidor HTTP de esta instancia con tope de memoria y comillas de systemd', () => {
  const unit = serviceUnit({ data: '/home/a b/state %x', port: 47817, node: '/usr/bin/node', cli: '/opt/p/bin/phantom.mjs' });
  assert.match(unit, /^# Generado por phantom mcp-service/);
  assert.match(unit, /^ExecStart=\/usr\/bin\/node \/opt\/p\/bin\/phantom\.mjs --data "\/home\/a b\/state %%x" mcp --http --port 47817$/m);
  assert.match(unit, /^MemoryMax=768M$/m); assert.match(unit, /^Restart=on-failure$/m); assert.match(unit, /^WantedBy=default\.target$/m);
  assert.match(serviceUnit({ data: '/s/$HOME' }), /--data \/s\/\$\$HOME/);
  assert.notEqual(serviceName('/a'), serviceName('/b')); assert.equal(serviceName('/a'), serviceName('/a/'));
  assert.throws(() => serviceUnit({ data: 'relativo' }), /absoluto/);
});

test('install escribe, recarga y habilita; es idempotente; un cambio reinicia; uninstall retira', async t => {
  const f = await fixture(t), unit = `${serviceName(f.data)}.service`, file = path.join(f.home, '.config/systemd/user', unit);
  const dry = await mcpService('install', { ...f.options, dryRun: true });
  assert.deepEqual(dry.actions, ['create', 'daemon-reload', 'enable --now']); assert.equal(f.calls.length, 0);
  await assert.rejects(stat(file));
  const first = await mcpService('install', f.options);
  assert.equal(first.changed, true); assert.equal(first.url, 'http://127.0.0.1:47999/mcp');
  assert.deepEqual(f.calls, ['daemon-reload', `enable --now ${unit}`]);
  assert.match(await readFile(file, 'utf8'), /--port 47999/);
  assert.equal((await stat(path.join(f.data, 'mcp-http.token'))).mode & 0o777, 0o600, 'el token existe antes de arrancar');
  f.calls.length = 0;
  assert.equal((await mcpService('install', f.options)).changed, false);
  assert.deepEqual(f.calls, [`enable --now ${unit}`]);
  f.calls.length = 0;
  await mcpService('install', { ...f.options, port: 48000 });
  assert.deepEqual(f.calls, ['daemon-reload', `enable --now ${unit}`, `restart ${unit}`]);
  const status = await mcpService('status', { ...f.options, port: 48000 });
  assert.equal(status.installed, true); assert.equal(status.active, 'inactive'); assert.equal(status.reachable, false);
  f.calls.length = 0;
  await mcpService('uninstall', f.options);
  assert.deepEqual(f.calls, [`disable --now ${unit}`, 'daemon-reload']);
  await assert.rejects(stat(file));
  assert.equal((await mcpService('uninstall', f.options)).changed, false);
});

test('no toca una unidad ajena, ni corre fuera de Linux, ni con datos relativos', async t => {
  const f = await fixture(t), file = path.join(f.home, '.config/systemd/user', `${serviceName(f.data)}.service`);
  await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, '[Service]\nExecStart=/bin/true\n');
  for (const action of ['install', 'uninstall', 'status']) await assert.rejects(mcpService(action, f.options), /no lo generó Phantom/);
  assert.equal(await readFile(file, 'utf8'), '[Service]\nExecStart=/bin/true\n');
  await assert.rejects(mcpService('install', { ...f.options, platform: 'darwin' }), /solo en Linux/);
  await assert.rejects(mcpService('install', { ...f.options, data: 'rel' }), /absoluto/);
  await assert.rejects(mcpService('reiniciar', f.options), /install, uninstall o status/);
});
