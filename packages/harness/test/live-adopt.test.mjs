import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contract } from '../src/contract.mjs';
import { registerLive } from '../src/live.mjs';
import { Store } from '../src/store.mjs';
import { commitBase } from './helpers.mjs';

const bin = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const pass = { name: 'ok', argv: [process.execPath, '-e', '0'] };
const fail = { name: 'ko', argv: [process.execPath, '-e', 'process.exit(1)'] };

async function repo(t, policy = { judgeRequired: ['src'] }) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-adopt-'));
  const root = path.join(home, 'repo');
  await mkdir(path.join(root, 'docs'), { recursive: true }); await mkdir(path.join(root, 'src')); await mkdir(path.join(root, 'test'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'docs/a.md'), 'uno\n');
  await writeFile(path.join(root, 'src/x.mjs'), 'export const x = 1;\n');
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify(policy));
  commitBase(root);
  const store = new Store(path.join(home, 'state', 'phantom.sqlite'));
  t.after(async () => { store.close(); await rm(home, { recursive: true, force: true }); });
  return { home, root, store, artifacts: path.join(home, 'artifacts') };
}

const verdictFor = status => ({ items }) => ({ verdicts: items.map(item => ({ id: item.id, status, evidence: 'ok' })), summary: 'resumen' });
const adopt = (f, { risk = 'medium', checks = [pass], status = 'met', calls = [] } = {}) => registerLive(f.store, {
  goal: 'Cierre de exploración', workspace: f.root, artifacts: f.artifacts,
  classification: { mode: 'exploration', risk, reasons: ['cambio acotado'] },
  judge: { model: 'x/y', requirements: ['Actualiza la documentación'], checks, run: async input => { calls.push(input); return verdictFor(status)(input); } },
});

test('riesgo medio: checks y judge pasan, se completa con los requisitos y sin ejecutor', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const calls = [], task = await adopt(f, { calls });
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].items.some(item => item.text === 'Actualiza la documentación'));
  assert.ok(!calls[0].items.some(item => item.id === 'tests'));
  assert.equal(task.contract.classification.risk, 'medium');
  assert.equal(f.store.run(task.latestRun).judge.passed, true);
});

test('el judge recibe el ítem de calidad de tests solo si el parche toca tests', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'test/a.test.mjs'), 'export {};\n');
  const calls = [], task = await adopt(f, { calls });
  assert.equal(task.status, 'completed', task.reason);
  assert.ok(calls[0].items.some(item => item.id === 'tests'));
});

test('un check fallido bloquea con la causa y no llama al judge', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const calls = [], task = await adopt(f, { checks: [fail], calls });
  assert.equal(task.status, 'blocked'); assert.match(task.reason, /ko/);
  assert.equal(calls.length, 0);
});

test('un judge que rechaza deja la tarea blocked con la causa', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const task = await adopt(f, { status: 'unmet' });
  assert.equal(task.status, 'blocked'); assert.match(task.reason, /judge_rejected/);
});

test('judgeRequired exige riesgo alto; con alto se completa', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'src/x.mjs'), 'export const x = 2;\n');
  await assert.rejects(adopt(f), /src\/x\.mjs/);
  assert.equal(f.store.list().length, 0);
  const task = await adopt(f, { risk: 'high' });
  assert.equal(task.status, 'completed', task.reason);
});

test('AGENTS.md, phantom.policy.json, phantom.models.json y enlaces simbólicos se rechazan siempre', async t => {
  for (const make of [
    root => writeFile(path.join(root, 'AGENTS.md'), 'x\n'),
    root => writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['src'], live: { lowRisk: true } })),
    root => writeFile(path.join(root, 'phantom.models.json'), '{}\n'),
    root => symlink('docs/a.md', path.join(root, 'enlace.md')),
  ]) {
    const f = await repo(t);
    await make(f.root);
    await assert.rejects(adopt(f, { risk: 'high' }));
    assert.equal(f.store.list().length, 0);
  }
});

test('riesgo medio exige check, requisito y modelo', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const base = { goal: 'g', workspace: f.root, artifacts: f.artifacts, classification: { mode: 'defined', risk: 'medium', reasons: ['r'] } };
  for (const judge of [undefined, { model: 'x/y', requirements: ['r'], checks: [] }, { model: 'x/y', requirements: [], checks: [pass] }, { requirements: ['r'], checks: [pass] }]) {
    await assert.rejects(registerLive(f.store, { ...base, judge }), /check.*requisito.*modelo/);
  }
  assert.equal(f.store.list().length, 0);
});

test('el contrato live admite judge y model solo con riesgo medio o alto', () => {
  const base = { goal: 'g', lane: 'live', workspace: '/tmp/x', scope: ['docs/a.md'] };
  const extra = { model: 'a/b', judge: { requirements: ['r'] } };
  for (const classification of [undefined, { mode: 'defined', risk: 'low', reasons: ['r'] }]) {
    assert.throws(() => contract({ ...base, ...extra, ...(classification ? { classification } : {}) }), /live no admite/);
  }
  for (const risk of ['medium', 'high']) {
    const spec = contract({ ...base, ...extra, classification: { mode: 'defined', risk, reasons: ['r'] } });
    assert.equal(spec.model, 'a/b'); assert.deepEqual(spec.judge.requirements, ['r']);
  }
});

test('CLI: --risk medium sin --check, --require o --model falla sin crear tarea', async t => {
  const f = await repo(t);
  await writeFile(path.join(f.root, 'docs/a.md'), 'dos\n');
  const data = path.join(f.home, 'cli');
  const r = spawnSync(process.execPath, [bin, 'live', 'g', '--risk', 'medium', '--reason', 'r', '--check', JSON.stringify(pass.argv), '--workspace', f.root, '--data', data], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--require/);
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try { assert.equal(store.list().length, 0); } finally { store.close(); }
});
