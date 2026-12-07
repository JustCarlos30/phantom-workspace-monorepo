import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpClient, parseArguments, runProcess, safeTreePath, smoke } from '../scripts/deploy-conventions.mjs';
import { Conventions, conventionInput } from '../src/conventions.mjs';
import { cliFile } from '../src/package-info.mjs';

const script = fileURLToPath(new URL('../scripts/deploy-conventions.mjs', import.meta.url));
async function temporary(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-deploy-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('argumentos requieren opt-in y solo permiten destinos autorizados relativos a HOME', () => {
  assert.deepEqual(parseArguments(['--apply', '--prefix', '.local', '--data', '.local/state/phantom'], '/tmp/isolated-home'), {
    prefix: '/tmp/isolated-home/.local', data: '/tmp/isolated-home/.local/state/phantom',
  });
  const invalid = [
    [], ['--prefix', '.local', '--data', '.local/state/phantom'],
    ['--apply', '--prefix', '/usr', '--data', '.local/state/phantom'],
    ['--apply', '--prefix', '../.local', '--data', '.local/state/phantom'],
    ['--apply', '--prefix', '.local', '--data', '.local/state/other'],
    ['--apply', '--prefix', '.local', '--data', '.local//state/phantom'],
    ['--apply', '--apply', '--prefix', '.local', '--data', '.local/state/phantom'],
    ['--apply', '--prefix', '.local', '--data'], ['--dry-run'],
  ];
  for (const args of invalid) assert.throws(() => parseArguments(args, '/tmp/isolated-home'));
});

test('invocar sin --apply falla antes de producir efectos en HOME', async t => {
  const home = await temporary(t);
  // Proceso real, con HOME aislado y sin depender del estado del usuario.
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [script, '--prefix', '.local', '--data', '.local/state/phantom'], {
    env: { ...process.env, HOME: home, XDG_STATE_HOME: path.join(home, 'state') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; });
  const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  clearTimeout(timer);
  assert.equal(code, 1); assert.match(stderr, /opt-in --apply/);
  assert.deepEqual(await readdir(home), []);
});

test('rutas rechazan enlaces existentes y rotos antes de escribir', async t => {
  const root = await temporary(t);
  await mkdir(path.join(root, 'real'));
  await symlink(path.join(root, 'real'), path.join(root, 'linked'));
  await symlink(path.join(root, 'missing'), path.join(root, 'broken'));
  await assert.rejects(safeTreePath(root, path.join(root, 'linked', 'new')), /Enlace inesperado/);
  await assert.rejects(safeTreePath(root, path.join(root, 'broken', 'new')), /Enlace inesperado/);
  await assert.rejects(safeTreePath(root, path.resolve(root, '../outside')), /fuera del ámbito/);
  await safeTreePath(root, path.join(root, 'real', 'new'));
  assert.deepEqual(await readdir(path.join(root, 'real')), []);
});

test('base mantenida contiene solo los tres acuerdos y es inmutable/idempotente', async t => {
  const base = JSON.parse(await readFile(new URL('../examples/convencions.json', import.meta.url), 'utf8'));
  assert.equal(base.id, 'convencions'); assert.equal(base.version, '0.1.0');
  assert.deepEqual(base.conventions.map(c => c.id), ['explicit-adoption', 'project-adaptation', 'explicit-readoption']);
  for (const c of base.conventions) {
    assert.deepEqual(c.scope, { actions: [], paths: ['.'] });
    assert.deepEqual(c.checks, []); assert.deepEqual(c.conflictsWith, []);
    assert.ok(c.sources.every(s => s.kind === 'conversation' && s.value.includes('Decisión explícita del usuario') && s.value.includes('task_20b0736f-c7ac-48d4-aa05-3fe95948559c')));
  }
  const input = conventionInput('conventions_register', { target: 'global', base });
  const catalog = new Conventions(':memory:'); t.after(() => catalog.close());
  const first = await catalog.register(null, input), second = await catalog.register(null, input);
  assert.equal(first.created, true); assert.equal(second.created, false); assert.deepEqual(first.ref, second.ref);
  await assert.rejects(catalog.register(null, { ...input, base: { ...base, description: 'Contenido distinto' } }), /conventions_immutable/);
  assert.deepEqual((await catalog.query(null, { operation: 'base', ref: first.ref })).base, base);
});

test('probe MCP real, adopción, conflicto, historial y reapertura quedan aislados', { timeout: 30000 }, async t => {
  const root = await temporary(t), result = await smoke(cliFile, root);
  assert.equal(result.persistenceVerified, true);
  assert.equal(result.first.protocol.tools.length, 14);
  assert.equal(result.first.conflictRejected, true);
  assert.deepEqual(result.reopened.history.history.map(r => r.revision), [2, 1]);
  assert.equal(result.reopened.current.effective.length, 0);
  assert.equal(result.reopened.historical.effective.length, 1);
  assert.deepEqual((await readdir(result.data)).filter(name => /skills|knowledge|phantom\.sqlite/.test(name)), []);
});

test('timeout de procesos y de RPC termina hijos que no responden', { timeout: 15000 }, async t => {
  await assert.rejects(runProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 100 }), /Timeout/);
  const root = await temporary(t), stalled = path.join(root, 'stalled.mjs');
  await writeFile(stalled, 'process.stdin.resume(); setInterval(() => {}, 1000);\n');
  const client = new McpClient(stalled, path.join(root, 'data'), { timeoutMs: 200 });
  await assert.rejects(client.initialize(), /Timeout RPC/);
  await assert.rejects(client.close(), /no cerró limpiamente/);
  assert.equal(client.stopped, true); assert.equal(client.pending.size, 0);
});
