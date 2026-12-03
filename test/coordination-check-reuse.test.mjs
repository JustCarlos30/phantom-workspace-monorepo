import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { executeCoordinated } from '../src/coordination.mjs';
import { coordinationFixture, testExecutor, withDependencyChecks } from './coordination-helpers.mjs';

// El check del conjunto anota en qué workspace corre; así se cuenta cuántas veces corre sobre el padre.
async function countingFixture(t, { dependencies = false } = {}) {
  const f = await coordinationFixture(t);
  if (dependencies) await withDependencyChecks(f);
  const counter = path.join(f.home, 'runs.log');
  await writeFile(path.join(f.root, 'check.mjs'), `import { appendFileSync } from 'node:fs'; import assert from 'node:assert/strict'; import { readValue } from './api.mjs'; import { valueOf } from './client.mjs';
appendFileSync(${JSON.stringify(counter)}, process.cwd() + '\\n'); assert.equal(valueOf(readValue()), 42);\n`);
  const parent = await realpath(f.root);
  const parentRuns = async () => (await readFile(counter, 'utf8').catch(() => '')).split('\n').filter(line => line === parent).length;
  return { f, parentRuns };
}

const run = async (f, judge) => {
  const task = f.store.create({ ...f.spec, ...(judge ? { judge: { requirements: ['Conjunto correcto'] } } : {}) });
  const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null,
    executeChild: testExecutor(f), ...(judge ? { judge } : {}) });
  return { task, result, current: f.store.run(result.latestRun) };
};

test('con contenido publicado y dependencias idénticos el padre no se vuelve a verificar y la evidencia lo marca', async t => {
  const { f, parentRuns } = await countingFixture(t);
  const { task, result, current } = await run(f);
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(await parentRuns(), 0);
  const proof = current.evidence.at(-1);
  assert.equal(proof.stage, 'publication'); assert.equal(proof.stable, true); assert.equal(proof.passed, true);
  assert.ok(proof.snapshot);
  assert.ok(proof.checks.length && proof.checks.every(item => item.reusedFrom?.stage === 'integration_verification' && item.reusedFrom.snapshot === proof.snapshot && item.reusedFrom.reason));
  assert.equal(f.store.events(task.id).filter(event => event.type === 'verification.reused').length, 1);
});

for (const [name, tamper] of [
  ['la huella de dependencias difiere', async root => { await rm(path.join(root, 'node_modules')); await mkdir(path.join(root, 'node_modules')); await writeFile(path.join(root, 'node_modules', '.package-lock.json'), '{"otra":1}'); }],
  ['la huella no se puede calcular', async root => { await rm(path.join(root, 'node_modules')); await mkdir(path.join(root, 'node_modules', '.package-lock.json'), { recursive: true }); }],
]) {
  test(`si ${name} los checks del padre se ejecutan tras publicar`, async t => {
    const { f, parentRuns } = await countingFixture(t, { dependencies: true });
    const { task, result, current } = await run(f, async ({ items }) => {
      await tamper(f.root);
      return { verdicts: items.map(({ id }) => ({ id, status: 'met', evidence: 'api.mjs:1; fixture' })), summary: 'ok' };
    });
    assert.equal(result.status, 'completed', result.reason);
    assert.equal(await parentRuns(), 1);
    const proof = current.evidence.at(-1);
    assert.equal(proof.stage, 'publication'); assert.equal(proof.stable, true);
    assert.ok(proof.checks.every(item => !item.reusedFrom));
    assert.equal(f.store.events(task.id).some(event => event.type === 'verification.reused'), false);
  });
}
