import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgePolicy } from '../src/policy.mjs';
import { Store } from '../src/store.mjs';
import { commitBase } from './helpers.mjs';

const bin = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const low = ['--risk', 'low', '--reason', 'solo documentación'];

async function repo(t, policy = { judgeRequired: ['src'], live: { lowRisk: true } }) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-lowrisk-'));
  const root = path.join(home, 'repo');
  await mkdir(path.join(root, 'docs'), { recursive: true }); await mkdir(path.join(root, 'src'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'docs/a.md'), 'uno\n');
  await writeFile(path.join(root, 'src/x.mjs'), 'export const x = 1;\n');
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify(policy));
  commitBase(root);
  t.after(() => rm(home, { recursive: true, force: true }));
  const cli = (...args) => spawnSync(process.execPath, [bin, ...args, '--workspace', root, '--data', path.join(home, 'cli'), '--json'], { encoding: 'utf8' });
  return { home, root, cli };
}

const stored = (f, out) => {
  const store = new Store(path.join(f.home, 'cli', 'phantom.sqlite'));
  try { return store.task(JSON.parse(out).task.id); } finally { store.close(); }
};

test('la política admite lowRisk sin live.paths, pero no sin lowRisk', async t => {
  const ok = await mkdtemp(path.join(tmpdir(), 'phantom-lowrisk-pol-'));
  t.after(() => rm(ok, { recursive: true, force: true }));
  for (const live of [{ lowRisk: true }, { lowRisk: true, paths: ['docs'] }]) {
    await writeFile(path.join(ok, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], live }));
    assert.equal((await judgePolicy(ok)).live.lowRisk, true);
  }
  for (const live of [{}, { lowRisk: false }, { lowRisk: 'si', paths: ['docs'] }, { lowRisk: true, paths: [] }]) {
    await writeFile(path.join(ok, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], live }));
    await assert.rejects(judgePolicy(ok), /policy_invalid/);
  }
});

test('live --risk low registra fuera de live.paths y guarda classification', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  await writeFile(path.join(f.root, 'otro.txt'), 'nuevo\n');
  const r = f.cli('live', 'g', ...low, '--doc', 'docs/a.md');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const task = stored(f, r.stdout);
  assert.equal(task.status, 'completed');
  assert.deepEqual(task.contract.scope, ['docs/a.md', 'otro.txt']);
  assert.deepEqual(task.contract.classification, { mode: 'defined', risk: 'low', reasons: ['solo documentación'], docs: ['docs/a.md'] });
});

test('el modo se respeta y classification se guarda también dentro de live.paths', async t => {
  const f = await repo(t, { judgeRequired: ['src'], live: { paths: ['docs'] } });
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const r = f.cli('live', 'g', ...low, '--mode', 'research');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.deepEqual(stored(f, r.stdout).contract.classification, { mode: 'research', risk: 'low', reasons: ['solo documentación'] });
});

test('sin --risk low o sin lowRisk se rechaza fuera de live.paths y dice qué hacer', async t => {
  for (const [policy, args] of [
    [{ judgeRequired: ['src'], live: { lowRisk: true, paths: ['docs'] } }, []],
    [{ judgeRequired: ['src'], live: { paths: ['docs'] } }, low],
  ]) {
    const f = await repo(t, policy);
    await writeFile(path.join(f.root, 'otro.txt'), 'nuevo\n');
    const r = f.cli('live', 'g', ...args);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr + r.stdout, /otro\.txt/);
    assert.match(r.stderr + r.stdout, /lowRisk|live\.paths|direct/);
  }
});

test('--risk low exige --reason', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'otro.txt'), 'nuevo\n');
  const r = f.cli('live', 'g', '--risk', 'low');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--reason/);
});

test('nunca admite judgeRequired, archivos protegidos ni enlaces simbólicos', async t => {
  for (const make of [
    root => writeFile(path.join(root, 'src/x.mjs'), 'export const x = 2;\n'),
    root => writeFile(path.join(root, 'AGENTS.md'), 'x\n'),
    root => writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['src'], live: { lowRisk: true }, }, null, 1)),
    root => symlink('docs/a.md', path.join(root, 'enlace.md')),
  ]) {
    const f = await repo(t);
    await make(f.root);
    const r = f.cli('live', 'g', ...low);
    assert.notEqual(r.status, 0);
    const store = new Store(path.join(f.home, 'cli', 'phantom.sqlite'));
    try { assert.equal(store.list().length, 0); } finally { store.close(); }
  }
});

test('lane --risk low responde live solo con lowRisk y sin judgeRequired', async t => {
  const f = await repo(t);
  const lane = (...a) => JSON.parse(f.cli('lane', ...a).stdout).lane;
  assert.equal(lane('otro.txt', 'docs/a.md', '--risk', 'low'), 'live');
  assert.equal(lane('otro.txt'), 'direct');
  assert.equal(lane('otro.txt', 'src/x.mjs', '--risk', 'low'), 'direct');
  const g = await repo(t, { judgeRequired: ['src'], live: { paths: ['docs'] } });
  assert.equal(JSON.parse(g.cli('lane', 'otro.txt', '--risk', 'low').stdout).lane, 'direct');
});
