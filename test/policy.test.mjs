import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { judgePolicy, judgeRequiredFiles, enginePolicy } from '../src/policy.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { execute } from '../src/runtime.mjs';
import { fixture } from './helpers.mjs';

async function policyRoot(t, text) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-policy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  if (text !== undefined) await writeFile(path.join(root, 'phantom.policy.json'), text);
  return root;
}

test('judgePolicy sin archivo no exige judge', async t => {
  assert.deepEqual(await judgePolicy(await policyRoot(t)), { judgeRequired: [] });
});

test('enginePolicy deniega por defecto y judgePolicy conserva la forma legacy', async t => {
  for (const text of [undefined, '{"judgeRequired":["src"]}']) {
    const root = await policyRoot(t, text);
    assert.deepEqual(await enginePolicy(root), []);
    assert.deepEqual(await judgePolicy(root), { judgeRequired: text ? ['src'] : [] });
  }
});

test('política admite proveedores explícitos sin alterar judgeRequired', async t => {
  const policy = { judgeRequired: ['src'], engines: ['openai', 'claude-code'] };
  const root = await policyRoot(t, JSON.stringify(policy));
  assert.deepEqual(await judgePolicy(root), policy);
  assert.deepEqual(await enginePolicy(root), policy.engines);
});

test('judgePolicy conserva mensajes legacy', async t => {
  await assert.rejects(judgePolicy(await policyRoot(t, '{}')),
    { message: 'policy_invalid: se requiere un objeto con judgeRequired como array de rutas' });
  await assert.rejects(judgePolicy(await policyRoot(t, '{"judgeRequired":["src","src"]}')),
    { message: 'policy_invalid: rutas duplicadas' });
});

for (const engines of [null, 'openai', [], ['openai', 'openai'], [''], [' openai'], ['openai '], ['openai\n'], ['openai/gpt-6.1-sol'], ['../openai'], ['*'], ['a\nb'], [1], [null], [{}]]) {
  test(`política rechaza engines ${JSON.stringify(engines)}`, async t => {
    const root = await policyRoot(t, JSON.stringify({ judgeRequired: [], engines }));
    await assert.rejects(judgePolicy(root), /^Error: policy_invalid: /);
    await assert.rejects(enginePolicy(root), /^Error: policy_invalid: /);
  });
}

for (const judgeRequired of [['src', 'bin/phantom.mjs'], [], ['.']]) {
  test(`judgePolicy acepta ${JSON.stringify(judgeRequired)}`, async t => {
    const policy = { judgeRequired };
    assert.deepEqual(await judgePolicy(await policyRoot(t, JSON.stringify(policy))), policy);
  });
}

for (const text of [
  '{', 'null', '[]', '42', '"src"', '{}',
  '{"judgeRequired":[],"extra":true}', '{"judgeRequired":"src"}',
  ...[null, 1, '', '/src', '../src', 'src/../file', 'src//file', 'src/', 'src/./file',
    '.git/config', '.phantom/state', 'src\\file', 'src/*', 'src/?', 'src/[a]', 'src\0file']
    .map(file => JSON.stringify({ judgeRequired: [file] })),
  '{"judgeRequired":["src","src"]}', '{"judgeRequired":[".","."]}',
]) {
  test(`judgePolicy rechaza ${text} con policy_invalid`, async t => {
    await assert.rejects(judgePolicy(await policyRoot(t, text)), /^Error: policy_invalid: /);
  });
}

test('judgeRequiredFiles coincide con archivo exacto', () => {
  assert.deepEqual(judgeRequiredFiles({ judgeRequired: ['src/gate.mjs'] }, ['src/gate.mjs', 'src/other.mjs']), ['src/gate.mjs']);
});

test('judgeRequiredFiles cubre directorios y conserva el orden del scope', () => {
  const scope = ['src/z.mjs', 'other.mjs', 'bin/tool.mjs', 'src/a.mjs'];
  assert.deepEqual(judgeRequiredFiles({ judgeRequired: ['bin', 'src', 'src/z.mjs'] }, scope), ['src/z.mjs', 'bin/tool.mjs', 'src/a.mjs']);
  assert.deepEqual(scope, ['src/z.mjs', 'other.mjs', 'bin/tool.mjs', 'src/a.mjs']);
});

test('judgeRequiredFiles no confunde prefijos de nombre', () => {
  assert.deepEqual(judgeRequiredFiles({ judgeRequired: ['src/gate'] }, ['src/gate.mjs', 'src/gateway/a', 'src/gate/a', 'src/gate']), ['src/gate/a', 'src/gate']);
});

test('judgeRequiredFiles punto cubre todo y vacío no cubre nada', () => {
  const scope = ['z.mjs', 'src/a.mjs'];
  assert.deepEqual(judgeRequiredFiles({ judgeRequired: ['.'] }, scope), scope);
  assert.deepEqual(judgeRequiredFiles({ judgeRequired: [] }, scope), []);
});

for (const file of ['phantom.policy.json', 'sub/phantom.policy.json']) {
  test(`contract protege ${file}`, () => {
    assert.throws(() => contract({ goal: 'x', lane: 'direct', workspace: '/tmp/repo', scope: [file],
      checks: [{ name: 'check', argv: ['node', 'check.mjs'] }] }),
    { message: `Archivo protegido dentro del alcance: ${file}` });
  });
}

test('lintContract exige judge para rutas cubiertas en orden', async t => {
  const { root, spec } = await fixture(t);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":["."]}');
  assert.deepEqual((await lintContract({ ...spec, scope: ['sum.mjs', 'new.mjs'] })).errors,
    ['judge obligatorio por política (phantom.policy.json): sum.mjs, new.mjs']);
});

test('lintContract admite judge declarado y scope no cubierto', async t => {
  const { root, spec } = await fixture(t);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":["sum.mjs"]}');
  assert.deepEqual((await lintContract({ ...spec, judge: {} })).errors, []);
  assert.deepEqual((await lintContract({ ...spec, scope: ['new.mjs'] })).errors, []);
});

test('lintContract devuelve policy_invalid como error', async t => {
  const { root, spec } = await fixture(t);
  await writeFile(path.join(root, 'phantom.policy.json'), '{}');
  const { errors } = await lintContract(spec);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^policy_invalid: /);
});

test('lintContract no exige judge a hijos cuando responde el padre', async t => {
  const { root, spec } = await fixture(t);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":["."]}');
  const { workspace, lane, ...child } = spec;
  const input = { ...spec, lane: 'coordinated', judge: {}, coordination: { children: [{ key: 'sum', ...child }] } };
  assert.deepEqual((await lintContract(input)).errors, []);
  const { judge, ...withoutJudge } = input;
  assert.deepEqual((await lintContract(withoutJudge)).errors,
    ['judge obligatorio por política (phantom.policy.json): sum.mjs']);
});

test('execute bloquea por política antes de arrancar un motor', async t => {
  const { root, store, spec, home } = await fixture(t);
  const task = store.create(spec);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":["sum.mjs"]}');
  await execute(store, task.id, { binary: path.join(home, 'nonexistent-engine'), knowledge: null, skills: null });
  const result = store.task(task.id);
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /judge_required_by_policy/);
  assert.equal(result.latestRun, null);
  assert.equal(store.events(task.id).some(event => event.type === 'engine.connected'), false);
});

test('execute propaga una política inválida al bloqueo de admisión', async t => {
  const { root, store, spec } = await fixture(t);
  const task = store.create(spec);
  await writeFile(path.join(root, 'phantom.policy.json'), 'null');
  await execute(store, task.id, { knowledge: null, skills: null });
  assert.equal(store.task(task.id).status, 'blocked');
  assert.match(store.task(task.id).reason, /^policy_invalid: /);
});

test('execute exime a hijos reales y conserva la validación del coordinador', async t => {
  const { root, store, spec, home } = await fixture(t);
  const { workspace, lane, ...fields } = spec;
  const parent = store.create({ ...spec, lane: 'coordinated', judge: {}, coordination: { children: [{ key: 'sum', ...fields }] } });
  const run = store.begin(parent.id, {}, root);
  const child = store.createChild(run.id, 'sum', spec);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":["."]}');
  assert.equal(store.task(child.id).parentRunId, run.id);
  await execute(store, child.id, { model: 'test/model', binary: path.join(home, 'nonexistent-engine'), knowledge: null, skills: null });
  assert.equal(store.task(child.id).status, 'blocked');
  assert.equal(store.task(child.id).reason, 'El hijo solo se ejecuta desde su coordinador vigente');
});
