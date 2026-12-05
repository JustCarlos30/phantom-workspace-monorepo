import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { executeCoordinated } from '../src/coordination.mjs';
import { coordinationFixture, testExecutor } from './coordination-helpers.mjs';

// La card corre su suite completa una vez (base e integración) aunque su check sea affected por defecto;
// los hijos solo corren los tests que tocan su scope.
test('la card verifica la suite completa; affected solo reduce a los hijos', { timeout: 60000 }, async t => {
  const f = await coordinationFixture(t);
  await mkdir(path.join(f.root, 't'));
  const body = (imports, name) => `import test from 'node:test';\n${imports}\ntest('${name}', () => {});\n`;
  await writeFile(path.join(f.root, 't/api.test.mjs'), body("import '../api.mjs';", 'api'));
  await writeFile(path.join(f.root, 't/ajeno.test.mjs'), body('', 'ajeno'));
  execFileSync('git', ['-C', f.root, 'add', 't']);
  execFileSync('git', ['-C', f.root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'tests']);
  const suite = { name: 'Suite', argv: [process.execPath, '--test', 't/*.test.mjs'] };
  const spec = { ...f.spec, checks: [...f.spec.checks, suite],
    coordination: { ...f.spec.coordination, children: f.spec.coordination.children.map(child => ({ ...child, checks: [...child.checks, suite] })) } };
  const task = f.store.create(spec);
  assert.equal(task.contract.checks[1].affected, true, 'el contrato lo marca por defecto');
  const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f) });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun), directory = path.join(f.home, 'artifacts', run.id);
  const baseline = JSON.parse(await readFile(path.join(directory, 'baseline-checks.json'), 'utf8')).find(r => r.name === 'Suite');
  assert.equal(baseline.affected, undefined); assert.equal(baseline.tests.counts.passed, 2, 'la base de la card corre todo');
  const final = run.evidence.flatMap(item => item.checks ?? []).filter(r => r.name === 'Suite');
  assert.ok(final.length && final.every(r => r.affected === undefined && r.tests.counts.passed === 2), 'integración con la suite completa');
});
