import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fixture } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';
import { processIdentity, processStatus } from '../src/process-identity.mjs';
import { processTracker, instanceDirectory } from '../src/managed-process.mjs';
import { check } from '../src/checks.mjs';
import { sweepOrphans } from '../src/process-sweep.mjs';
import { scopeSupport, probeScopes, scopeLimits, scopeFor, scopeCommand, ownerMarker, parseOwner, listScopes, unitPrefix, resolveExecutable } from '../src/process-scope.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const linuxEnv = { XDG_RUNTIME_DIR: '/run/user/1000' };
const real = process.platform === 'linux' && !process.env.PHANTOM_SCOPE && process.env.PHANTOM_CGROUPS !== '0' ? scopeSupport() : { available: false };
const unavailable = () => ({ available: false, reason: 'sondeo inyectado' });

test('el sondeo decide el scope y se degrada sin systemd', () => {
  let calls = 0;
  const probe = () => { calls++; return { available: true, slice: '/sys/fs/cgroup/x/phantom.slice' }; };
  assert.equal(scopeSupport({ env: linuxEnv, platform: 'darwin', probe }).available, false);
  assert.match(scopeSupport({ env: { ...linuxEnv, PHANTOM_CGROUPS: '0' }, platform: 'linux', probe }).reason, /PHANTOM_CGROUPS=0/);
  assert.equal(scopeSupport({ env: { ...linuxEnv, PHANTOM_SCOPE: 'phantom-a.scope' }, platform: 'linux', probe }).nested, 'phantom-a.scope');
  assert.match(scopeSupport({ env: {}, platform: 'linux', probe }).reason, /sesión de usuario/);
  assert.equal(calls, 0);
  assert.equal(scopeSupport({ env: linuxEnv, platform: 'linux', probe }).available, true);
  assert.equal(scopeSupport({ env: linuxEnv, platform: 'linux', probe: unavailable }).available, false);
  const ok = probeScopes({ run: () => ({ status: 0, stdout: '0::/user.slice/user-1000.slice/user@1000.service/phantom.slice/run-r1.scope\n' }) });
  assert.deepEqual(ok, { available: true, slice: '/sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/phantom.slice' });
  assert.deepEqual(probeScopes({ run: () => ({ status: 0, stdout: '12:pids:/x\n' }) }), { available: true, slice: null });
  assert.match(probeScopes({ run: () => ({ status: 1, stderr: 'Failed to connect to bus' }) }).reason, /bus/);
  assert.match(probeScopes({ run: () => ({ error: new Error('spawnSync systemd-run ENOENT') }) }).reason, /ENOENT/);
});

test('topes por tipo, por entorno y por opción; valores inválidos se rechazan', () => {
  assert.deepEqual(scopeLimits('check', { env: {} }), { memoryMax: '4G', cpuWeight: 50 });
  assert.deepEqual(scopeLimits('engine', { env: {} }), { memoryMax: '3G', cpuWeight: 100 });
  assert.deepEqual(scopeLimits('otro', { env: {} }), { memoryMax: '2G', cpuWeight: 100 });
  assert.deepEqual(scopeLimits('check', { env: { PHANTOM_MEMORY_MAX: '8G', PHANTOM_CPU_WEIGHT_CHECK: '20' } }), { memoryMax: '8G', cpuWeight: 20 });
  assert.deepEqual(scopeLimits('check', { env: { PHANTOM_MEMORY_MAX_CHECK: '512M' }, limits: { memoryMax: '1G' } }), { memoryMax: '1G', cpuWeight: 50 });
  assert.throws(() => scopeLimits('check', { env: { PHANTOM_MEMORY_MAX_CHECK: '4 GB' } }), /MemoryMax inválido/);
  assert.throws(() => scopeLimits('check', { env: { PHANTOM_CPU_WEIGHT: '0' } }), /CPUWeight inválido/);
});

test('el comando de scope y la marca de dueño identifican la instancia', () => {
  const dataDir = '/tmp/con:dos puntos/phantom';
  const scope = scopeFor({ kind: 'check', processId: 'process_1', runId: 'run_9', dataDir, limits: { memoryMax: '4G', cpuWeight: 50 }, support: { slice: '/sys/fs/cgroup/u/phantom.slice' } });
  assert.ok(scope.unit.startsWith(unitPrefix(dataDir)) && scope.unit.endsWith('-check-process_1.scope'));
  assert.equal(scope.cgroup, `/sys/fs/cgroup/u/phantom.slice/${scope.unit}`);
  assert.match(scope.description, /run=run_9 process=process_1$/);
  const wrapped = scopeCommand(scope, 'npm', ['test', '--', '-x']);
  assert.equal(wrapped.command, 'systemd-run');
  assert.deepEqual(wrapped.args.slice(0, 5), ['--user', '--scope', '--quiet', '--collect', '--slice=phantom.slice']);
  assert.ok(wrapped.args.includes(`--unit=${scope.unit}`) && wrapped.args.includes('MemoryMax=4G') && wrapped.args.includes('CPUWeight=50'));
  assert.deepEqual(wrapped.args.slice(wrapped.args.indexOf('--')), ['--', 'npm', 'test', '--', '-x']);
  assert.notEqual(unitPrefix(dataDir), unitPrefix('/tmp/otra'));
  assert.deepEqual(parseOwner(ownerMarker(dataDir, 'run_9', 'process_1')), { dataDir, runId: 'run_9', processId: 'process_1' });
  assert.equal(parseOwner('sin-marca'), null);
  assert.equal(resolveExecutable('definitivamente-no-existe-xyz'), null);
  assert.equal(resolveExecutable(process.execPath), process.execPath);
  const calls = [];
  const run = (command, args) => {
    calls.push(args[1]);
    return args[1] === 'list-units' ? { status: 0, stdout: `${unitPrefix(dataDir)}check-process_1.scope loaded active running Phantom\n` }
      : { status: 0, stdout: `Id=${unitPrefix(dataDir)}check-process_1.scope\nDescription=${scope.description}\nActiveState=active\n` };
  };
  assert.deepEqual(listScopes(dataDir, { run }), [{ unit: `${unitPrefix(dataDir)}check-process_1.scope`, state: 'active', runId: 'run_9', processId: 'process_1', description: scope.description }]);
  assert.deepEqual(calls, ['list-units', 'show']);
});

test('sin scope el árbol lleva la marca de dueño y el recibo explica el motivo', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root), directory = path.join(f.home, 'artifacts', run.id);
  await mkdir(directory, { recursive: true });
  const script = "console.log(process.env.PHANTOM_OWNER + '|' + (process.env.PHANTOM_SCOPE ?? ''))";
  const tracker = processTracker(f.store, run.id, directory, { cgroups: { probe: unavailable } });
  const result = await check(f.root, { name: 'marca', argv: [process.execPath, '-e', script], cwd: '.', timeoutMs: 5000 }, undefined, tracker);
  assert.equal(result.passed, true, result.error);
  const record = f.store.run(run.id).processes[0];
  assert.equal(result.stdout.trim(), `${ownerMarker(instanceDirectory(f.store), run.id, record.id)}|`);
  const receipt = JSON.parse(await readFile(record.journal, 'utf8'));
  assert.equal(receipt.owner, ownerMarker(instanceDirectory(f.store), run.id, record.id));
  assert.equal(receipt.scope.unit, null); assert.match(receipt.scope.reason, /sondeo inyectado|PHANTOM_CGROUPS|scope|systemd/);
  f.store.finish(run.id, 'blocked', 'fin');
});

const sleeper = (env, t) => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { env: { ...process.env, ...env }, detached: true, stdio: 'ignore' });
  child.unref();
  t.after(() => { try { process.kill(child.pid, 'SIGKILL'); } catch { /* ya terminó */ } });
  return child;
};
const waitIdentity = async pid => { for (let i = 0; i < 100; i++) { try { const id = processIdentity(pid); if (id.state !== 'Z') return id; } catch { /* aún no */ } await delay(20); } throw new Error('sin identidad'); };

test('el barrido lista en seco y termina solo huérfanos de su instancia', { skip: process.platform !== 'linux' && 'requiere /proc' }, async t => {
  const f = await fixture(t), dataDir = instanceDirectory(f.store);
  const deadTask = f.store.create(f.spec), dead = f.store.begin(deadTask.id, await snapshot(f.root), f.root);
  f.store.patchRun(dead.id, { owner: { ...processIdentity(), start: '0' } });
  const orphan = sleeper({ PHANTOM_OWNER: ownerMarker(dataDir, dead.id, 'process_huerfano') }, t);
  const foreign = sleeper({ PHANTOM_OWNER: ownerMarker(path.join(f.home, 'otra-instancia'), dead.id, 'process_ajeno') }, t);
  const plain = sleeper({ PHANTOM_OWNER: '' }, t);
  const missing = sleeper({ PHANTOM_OWNER: ownerMarker(dataDir, 'run_inexistente', 'process_x') }, t);
  const identities = await Promise.all([orphan, foreign, plain, missing].map(c => waitIdentity(c.pid)));
  const support = { available: false, reason: 'prueba' };
  const listed = await sweepOrphans(f.store, { dataDir, dryRun: true, support });
  assert.deepEqual(listed.orphans.map(o => o.pid).sort(), [orphan.pid, missing.pid].sort());
  assert.equal(listed.terminated.length, 0);
  assert.ok(identities.every(id => processStatus(id).status === 'alive'), 'el modo en seco no mata');
  // Un intento vivo con controlador vivo (este proceso) se respeta.
  const root2 = path.join(f.home, 'repo2'); execFileSync('git', ['init', '--quiet', root2]);
  const liveTask = f.store.create({ ...f.spec, workspace: root2 }), active = f.store.begin(liveTask.id, await snapshot(root2), root2);
  const kept = sleeper({ PHANTOM_OWNER: ownerMarker(dataDir, active.id, 'process_vivo') }, t), keptId = await waitIdentity(kept.pid);
  const swept = await sweepOrphans(f.store, { dataDir, support, graceMs: 2000 });
  assert.deepEqual(swept.terminated.map(o => o.pid).sort(), [orphan.pid, missing.pid].sort());
  assert.equal(swept.survivors.length, 0);
  assert.ok(swept.kept.some(k => k.pid === kept.pid && /Controlador activo/.test(k.reason)));
  assert.equal(processStatus(identities[0]).status === 'alive', false); assert.equal(processStatus(identities[3]).status === 'alive', false);
  assert.equal(processStatus(identities[1]).status, 'alive'); assert.equal(processStatus(identities[2]).status, 'alive'); assert.equal(processStatus(keptId).status, 'alive');
  f.store.finish(active.id, 'blocked', 'fin');
});

test('CLI processes-sweep --dry-run --json lista sin terminar', { skip: process.platform !== 'linux' && 'requiere /proc' }, async t => {
  const f = await fixture(t), data = path.dirname(f.store.file);
  const task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' } });
  const orphan = sleeper({ PHANTOM_OWNER: ownerMarker(data, run.id, 'process_cli') }, t), id = await waitIdentity(orphan.pid);
  const env = { ...process.env, PHANTOM_HOME: data, PHANTOM_CGROUPS: '0' };
  const dry = JSON.parse(execFileSync(process.execPath, [cli, 'processes-sweep', '--dry-run', '--json'], { env, encoding: 'utf8' }));
  assert.deepEqual(dry.orphans.map(o => o.pid), [orphan.pid]); assert.equal(dry.dryRun, true);
  assert.equal(processStatus(id).status, 'alive');
  const text = execFileSync(process.execPath, [cli, 'processes-sweep'], { env, encoding: 'utf8' });
  assert.match(text, /Terminados: 1\. Sobreviven: 0\./);
  assert.notEqual(processStatus(id).status, 'alive');
});

test('systemd real: el check corre en su scope con tope y lo escapado por setsid muere', { skip: !real.available && `sin systemd-run --user: ${real.reason ?? 'no disponible'}` }, async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root), directory = path.join(f.home, 'artifacts', run.id);
  await mkdir(directory, { recursive: true });
  const tracker = processTracker(f.store, run.id, directory, { cgroups: { limits: { check: { memoryMax: '256M', cpuWeight: 30 } } } });
  const inside = await check(f.root, { name: 'cgroup', argv: [process.execPath, '-e', "process.stdout.write(require('fs').readFileSync('/proc/self/cgroup','utf8')+'|'+process.env.PHANTOM_SCOPE)"], cwd: '.', timeoutMs: 10000 }, undefined, tracker);
  assert.equal(inside.passed, true, inside.error + inside.stderr);
  const record = f.store.run(run.id).processes[0], receipt = JSON.parse(await readFile(record.journal, 'utf8'));
  assert.equal(receipt.scope.memoryMax, '256M'); assert.equal(receipt.scope.cpuWeight, 30);
  assert.match(inside.stdout, new RegExp(`phantom\\.slice/${receipt.scope.unit.replaceAll('.', '\\.')}\\n\\|${receipt.scope.unit.replaceAll('.', '\\.')}$`));
  // Un nieto que se va a otra sesión escapa del grupo pero no del cgroup: el guardián lo detecta y lo mata.
  const escape = "const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',detached:true});console.log(c.pid);setTimeout(()=>process.exit(0),300);";
  const escaped = await check(f.root, { name: 'escape', argv: [process.execPath, '-e', escape], cwd: '.', timeoutMs: 10000 }, undefined, tracker);
  assert.equal(escaped.passed, false); assert.match(escaped.error, /segundo plano/);
  const second = f.store.run(run.id).processes[1], unit = JSON.parse(await readFile(second.journal, 'utf8')).scope.unit;
  assert.equal(spawnSync('systemctl', ['--user', 'is-active', unit], { encoding: 'utf8' }).stdout.trim() === 'active', false);
  assert.notEqual(ownerOf(Number(escaped.stdout.trim())), ownerMarker(instanceDirectory(f.store), run.id, second.id), 'el proceso escapado sigue vivo');
  assert.ok(f.store.run(run.id).processes.every(p => p.quiet));
  f.store.finish(run.id, 'blocked', 'fin');
});

test('systemd real: el barrido detiene el scope huérfano de su instancia', { skip: !real.available && `sin systemd-run --user: ${real.reason ?? 'no disponible'}` }, async t => {
  const f = await fixture(t), dataDir = instanceDirectory(f.store);
  const task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' } });
  const scope = scopeFor({ kind: 'check', processId: 'process_scope', runId: run.id, dataDir, limits: { memoryMax: '128M', cpuWeight: 10 }, support: real });
  // Sin marca en el entorno: solo el scope lo delata.
  const wrapped = scopeCommand(scope, 'sleep', ['300']), env = { ...process.env }; delete env.PHANTOM_OWNER;
  const child = spawn(wrapped.command, wrapped.args, { env, detached: true, stdio: 'ignore' }); child.unref();
  t.after(() => spawnSync('systemctl', ['--user', 'stop', scope.unit], { stdio: 'ignore' }));
  for (let i = 0; i < 100 && spawnSync('systemctl', ['--user', 'is-active', scope.unit], { encoding: 'utf8' }).stdout.trim() !== 'active'; i++) await delay(20);
  const dry = await sweepOrphans(f.store, { dataDir, dryRun: true });
  assert.deepEqual(dry.orphans.filter(o => o.type === 'unit').map(o => o.unit), [scope.unit]);
  const swept = await sweepOrphans(f.store, { dataDir });
  assert.deepEqual(swept.terminated.map(o => o.unit), [scope.unit]);
  assert.notEqual(spawnSync('systemctl', ['--user', 'is-active', scope.unit], { encoding: 'utf8' }).stdout.trim(), 'active');
});

function ownerOf(pid) {
  try { return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').find(v => v.startsWith('PHANTOM_OWNER='))?.slice(14) ?? null; } catch { return null; }
}
