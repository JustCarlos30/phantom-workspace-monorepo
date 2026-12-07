import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, unlink, symlink, readdir, stat, chmod } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgePolicy, laneFor } from '../src/policy.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { registerLive } from '../src/live.mjs';
import { execute } from '../src/runtime.mjs';
import { Store } from '../src/store.mjs';
import { commitBase } from './helpers.mjs';

const bin = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const passCheck = { name: 'docs', argv: [process.execPath, '-e', "require('fs').readFileSync('docs/a.md')"] };

async function repo(t, policy = { judgeRequired: ['src'], live: { paths: ['docs', 'notes.txt'], checks: [passCheck] } }) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-live-'));
  const root = path.join(home, 'repo'); await mkdir(path.join(root, 'docs'), { recursive: true }); await mkdir(path.join(root, 'src'));
  execFileSync('git', ['init', '--quiet', '-b', 'work', root]);
  await writeFile(path.join(root, 'docs/a.md'), 'uno\n');
  await writeFile(path.join(root, 'docs/old.md'), 'viejo\n');
  await writeFile(path.join(root, 'src/x.mjs'), 'export const x = 1;\n');
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify(policy));
  commitBase(root);
  const store = new Store(path.join(home, 'state', 'phantom.sqlite'));
  t.after(async () => { store.close(); await rm(home, { recursive: true, force: true }); });
  return { home, root, store, artifacts: path.join(home, 'artifacts') };
}

async function policyRoot(t, value) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-live-policy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify(value));
  return root;
}

test('política live válida y sin clave live', async t => {
  const policy = { judgeRequired: ['src'], live: { paths: ['docs', 'README.md'], checks: [] } };
  assert.deepEqual(await judgePolicy(await policyRoot(t, policy)), policy);
  assert.equal(laneFor(await judgePolicy(await policyRoot(t, { judgeRequired: [] })), ['docs/a.md']).lane, 'direct');
});

test('política live mal formada o solapada con judgeRequired es policy_invalid', async t => {
  for (const live of [[], 'docs', { paths: [] }, { paths: ['docs', 'docs'] }, { paths: ['docs'], extra: 1 }, { paths: ['../x'] }, { paths: ['docs'], checks: {} }, { paths: ['docs'], checks: [{ name: 'x' }] }]) {
    await assert.rejects(judgePolicy(await policyRoot(t, { judgeRequired: [], live })), /policy_invalid/);
  }
  for (const [judge, live] of [[['src'], ['src']], [['src'], ['src/a']], [['src/a'], ['src']], [['.'], ['docs']], [['src'], ['.']]]) {
    await assert.rejects(judgePolicy(await policyRoot(t, { judgeRequired: judge, live: { paths: live } })), /policy_invalid: rutas live solapadas/);
  }
});

test('laneFor: todo live, mezcla, judge y lista vacía', () => {
  const policy = { judgeRequired: ['src'], live: { paths: ['docs', 'notes.txt'] } };
  assert.deepEqual(laneFor(policy, ['docs/a.md', 'notes.txt']), { lane: 'live', judge: false, files: { live: ['docs/a.md', 'notes.txt'], judge: [], other: [] } });
  assert.deepEqual(laneFor(policy, ['docs/a.md', 'b.txt']), { lane: 'direct', judge: false, files: { live: ['docs/a.md'], judge: [], other: ['b.txt'] } });
  assert.deepEqual(laneFor(policy, ['src/x.mjs', 'docs/a.md']), { lane: 'direct', judge: true, files: { live: ['docs/a.md'], judge: ['src/x.mjs'], other: [] } });
  assert.deepEqual(laneFor(policy, []), { lane: 'direct', judge: false, files: { live: [], judge: [], other: [] } });
  assert.equal(laneFor(policy, ['docsx/a.md']).lane, 'direct');
});

test('contrato live válido y campos prohibidos', () => {
  const base = { goal: 'g', lane: 'live', workspace: '/tmp/x', scope: ['docs/a.md'] };
  const spec = contract(base);
  assert.equal(spec.lane, 'live'); assert.deepEqual(spec.checks, []);
  assert.throws(() => contract({ ...base, scope: [] }), /alcance/);
  for (const [key, value] of Object.entries({ judge: {}, git: { message: 'm' }, shell: { commands: ['ls'] }, coordination: {}, dependencies: [], skills: {}, model: 'a/b', variant: 'low' })) {
    assert.throws(() => contract({ ...base, [key]: value }), new RegExp(`live no admite ${key}`));
  }
  assert.throws(() => contract({ ...base, lane: 'otro' }), /inspect, direct, coordinated o live/);
});

test('registerLive completa con parche exacto y sin modelo', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const task = await registerLive(f.store, { goal: 'Actualizar docs', workspace: f.root, artifacts: f.artifacts });
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(task.contract.lane, 'live'); assert.deepEqual(task.contract.scope, ['docs/a.md']); assert.deepEqual(task.contract.checks.map(c => c.name), ['docs']);
  const run = f.store.run(task.latestRun);
  assert.equal(run.turns, 0); assert.equal(run.usage, null); assert.equal(run.evidence.at(-1).modelsCalled, 0);
  const patch = await readFile(run.evidence.at(-1).patch, 'utf8');
  assert.match(patch, /-uno/); assert.match(patch, /\+dos/);
  assert.ok(!path.relative(f.root, run.result.artifacts).startsWith('docs'));
  assert.ok(path.relative(f.root, run.result.artifacts).startsWith('..'));
});

test('registerLive rechaza archivos fuera de live.paths sin crear tarea', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  await writeFile(path.join(f.root, 'src/x.mjs'), 'export const x = 2;\n');
  await writeFile(path.join(f.root, 'otro.txt'), 'nuevo\n');
  await assert.rejects(registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts }), /otro\.txt.*src\/x\.mjs|src\/x\.mjs/);
  assert.equal(f.store.list().length, 0);
});

test('registerLive rechaza enlaces simbólicos y archivos protegidos', async t => {
  const f = await repo(t, { judgeRequired: [], live: { paths: ['docs'] } });
  await symlink('a.md', path.join(f.root, 'docs/link.md'));
  await writeFile(path.join(f.root, 'docs/AGENTS.md'), 'x\n');
  await assert.rejects(registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts }), /docs\/AGENTS\.md.*docs\/link\.md/);
  assert.equal(f.store.list().length, 0);
});

const gitAs = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8' });
const dos = async (root, text = 'dos\n') => { await writeFile(path.join(root, 'docs/a.md'), text); await writeFile(path.join(root, 'docs/nuevo.md'), text); };
const rule = /un solo archivo.*git worktree add.*docs\/a\.md, docs\/nuevo\.md/;

test('registerLive en main: dos archivos se rechazan sin tarea, uno se admite y otra rama admite varios', async t => {
  const f = await repo(t), git = gitAs;
  await dos(f.root);
  await assert.doesNotReject(registerLive(f.store, { goal: 'otra rama', workspace: f.root, artifacts: f.artifacts }));
  git(f.root, 'add', '.'); git(f.root, 'commit', '-qm', 'dos');
  git(f.root, 'branch', '-m', 'main');
  await dos(f.root, 'tres\n');
  const before = f.store.list().length;
  await assert.rejects(registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts }), rule);
  assert.equal(f.store.list().length, before);
  git(f.root, 'checkout', '-q', 'docs/nuevo.md');
  const one = await registerLive(f.store, { goal: 'uno', workspace: f.root, artifacts: f.artifacts });
  assert.equal(one.status, 'completed', one.reason);
});

test('registerLive rechaza dos archivos en un worktree enlazado que está en main', async t => {
  const f = await repo(t), linked = path.join(f.home, 'linked');
  gitAs(f.root, 'branch', '-m', 'side'); gitAs(f.root, 'worktree', 'add', '-q', '--detach', linked); gitAs(linked, 'switch', '-q', '-c', 'main');
  await dos(linked, 'cuatro\n');
  await assert.rejects(registerLive(f.store, { goal: 'g', workspace: linked, artifacts: f.artifacts }), rule);
  assert.equal(f.store.list().length, 0);
});

test('registerLive rechaza sin cambios', async t => {
  const f = await repo(t);
  await assert.rejects(registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts }), /No hay cambios/);
  assert.equal(f.store.list().length, 0);
});

test('registerLive registra archivo nuevo y borrado dentro de live.paths', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/nuevo.md'), 'hola\n');
  await unlink(path.join(f.root, 'docs/old.md'));
  const task = await registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts });
  assert.equal(task.status, 'completed', task.reason);
  assert.deepEqual(task.contract.scope, ['docs/nuevo.md', 'docs/old.md']);
  const patch = await readFile(f.store.run(task.latestRun).evidence.at(-1).patch, 'utf8');
  assert.match(patch, /\+hola/); assert.match(patch, /-viejo/);
});

test('check de la política que falla deja la tarea blocked', async t => {
  const f = await repo(t, { judgeRequired: [], live: { paths: ['docs'], checks: [{ name: 'falla', argv: [process.execPath, '-e', 'process.exit(1)'] }] } });
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const task = await registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts });
  assert.equal(task.status, 'blocked'); assert.match(task.reason, /falla/);
});

test('execute rechaza una tarea live sin arrancar motor', async t => {
  const f = await repo(t);
  const task = f.store.create({ goal: 'g', lane: 'live', workspace: f.root, scope: ['docs/a.md'] });
  await assert.rejects(execute(f.store, task.id, { model: 'claude-code/fake', binary: ['/nonexistent'] }), /phantom live/);
  assert.equal(f.store.task(task.id).status, 'ready');
});

async function tree(root) {
  const out = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name), rel = path.relative(root, file);
    if (rel === '.git' || rel.startsWith(`.git${path.sep}`) || !entry.isFile()) continue;
    out[rel] = { bytes: (await readFile(file)).toString('base64'), exec: ((await stat(file)).mode & 0o111) !== 0 };
  }
  return out;
}

test('el parche live reproduce el árbol de trabajo en un clon limpio de HEAD', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/run.sh'), '#!/bin/sh\necho hi\n');
  await writeFile(path.join(f.root, 'docs/img.bin'), Buffer.from([0, 1, 2, 255, 0, 10]));
  execFileSync('git', ['add', '.'], { cwd: f.root });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'más'], { cwd: f.root });
  // modificado y parcialmente en el índice
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  execFileSync('git', ['add', 'docs/a.md'], { cwd: f.root });
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\ntres\n');
  await unlink(path.join(f.root, 'docs/old.md'));
  await writeFile(path.join(f.root, 'docs/nuevo con espacios.md'), 'hola\n');
  await chmod(path.join(f.root, 'docs/run.sh'), 0o755);
  await writeFile(path.join(f.root, 'docs/img.bin'), Buffer.from([0, 9, 8, 255, 254, 0, 0]));

  const task = await registerLive(f.store, { goal: 'g', workspace: f.root, artifacts: f.artifacts });
  assert.equal(task.status, 'completed', task.reason);
  assert.deepEqual(task.contract.scope, ['docs/a.md', 'docs/img.bin', 'docs/nuevo con espacios.md', 'docs/old.md', 'docs/run.sh']);
  const patch = f.store.run(task.latestRun).evidence.at(-1).patch;

  const clone = path.join(f.home, 'clone');
  execFileSync('git', ['clone', '--quiet', f.root, clone]);
  execFileSync('git', ['apply', '-p1', patch], { cwd: clone });
  const expected = await tree(f.root), actual = await tree(clone);
  assert.equal(actual['docs/run.sh'].exec, true);
  assert.equal(actual['docs/old.md'], undefined);
  assert.deepEqual(actual, expected);
});

test('contrato live sin scope se rechaza', () => {
  assert.throws(() => contract({ goal: 'g', lane: 'live', workspace: '/tmp/x' }), /alcance/);
});

test('una política con live no altera la normalización de inspect, direct y coordinated', async t => {
  const root = await policyRoot(t, { judgeRequired: [] });
  const plain = JSON.stringify({ judgeRequired: [] }), withLive = JSON.stringify({ judgeRequired: [], live: { paths: ['docs'], checks: [] } });
  const checks = [{ name: 'c', argv: [process.execPath, '-e', '0'] }];
  const inputs = [
    { goal: 'g', lane: 'inspect', workspace: root },
    { goal: 'g', lane: 'direct', workspace: root, scope: ['a.txt'], checks },
    { goal: 'g', lane: 'coordinated', workspace: root, scope: ['a.txt', 'b.txt'], checks, coordination: { children: [{ key: 'uno', goal: 'u', scope: ['a.txt'], checks }, { key: 'dos', goal: 'd', scope: ['b.txt'], checks }] } },
  ];
  const run = async () => { const out = []; for (const input of inputs) out.push({ spec: contract(input), lint: await lintContract(input) }); return out; };
  await writeFile(path.join(root, 'phantom.policy.json'), plain);
  const before = await run();
  await writeFile(path.join(root, 'phantom.policy.json'), withLive);
  assert.deepEqual(await run(), before);
});

test('una clave live inválida hace fallar judgePolicy con policy_invalid sin política parcial', async t => {
  const root = await policyRoot(t, { judgeRequired: ['src'], live: { paths: ['docs'], bogus: true } });
  let result;
  await assert.rejects(async () => { result = await judgePolicy(root); }, /policy_invalid/);
  assert.equal(result, undefined);
});

test('CLI lane y live de extremo a extremo', async t => {
  const f = await repo(t);
  const cli = (...args) => spawnSync(process.execPath, [bin, ...args, '--workspace', f.root, '--data', path.join(f.home, 'cli')], { encoding: 'utf8' });
  const lane = cli('lane', 'docs/a.md', 'src/x.mjs');
  assert.equal(lane.status, 0, lane.stderr);
  assert.deepEqual(JSON.parse(lane.stdout), { lane: 'direct', judge: true, files: { live: ['docs/a.md'], judge: ['src/x.mjs'], other: [] } });
  assert.equal(JSON.parse(cli('lane', 'docs/a.md').stdout).lane, 'live');
  assert.notEqual(cli('live', 'g').status, 0);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const live = cli('live', 'Actualizar docs', '--json');
  assert.equal(live.status, 0, live.stderr);
  const { task, run } = JSON.parse(live.stdout);
  assert.equal(task.status, 'completed'); assert.equal(run.status, 'completed');
});
