import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { cliFile } from '../src/package-info.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';

async function registerCard(t, options = []) {
  const f = await coordinationFixture(t), file = path.join(f.home, 'plan.json');
  await writeFile(file, JSON.stringify(f.spec.coordination));
  const output = execFileSync(process.execPath, [cliFile, 'card', 'Integrar', '--workspace', f.root, '--data', path.join(f.home, 'state'),
    '--scope', 'api.mjs', '--scope', 'client.mjs', '--check', JSON.stringify([process.execPath, 'check.mjs']), '--protect', 'check.mjs',
    '--plan', file, '--json', ...options], { encoding: 'utf8' });
  const task = JSON.parse(output);
  assert.equal(task.kind, 'card');
  assert.equal(task.status, 'ready');
  return f.store.task(task.id).contract;
}

test('card con dos --require registra los requisitos y el presupuesto del judge por defecto', async t => {
  const requirements = ['La API conserva su formato', 'El cliente interpreta la respuesta'];
  const spec = await registerCard(t, ['--require', requirements[0], '--require', requirements[1]]);
  assert.deepEqual(spec.judge.requirements, requirements);
  assert.deepEqual(spec.judge.budget, { timeoutMs: 180000, maxTurns: 12 });
});

test('card con --judge y --judge-model registra el modelo y requisitos vacíos', async t => {
  const spec = await registerCard(t, ['--judge', '--judge-model', 'otro/modelo']);
  assert.equal(spec.judge.model, 'otro/modelo');
  assert.deepEqual(spec.judge.requirements, []);
});

test('do rechaza --require con un error que menciona card', async t => {
  const f = await coordinationFixture(t);
  assert.throws(() => execFileSync(process.execPath, [cliFile, 'do', 'Integrar', '--workspace', f.root,
    '--data', path.join(f.home, 'state'), '--require', 'La API conserva su formato', '--json'], { encoding: 'utf8', stdio: 'pipe' }), error => {
    assert.equal(error.status, 1);
    assert.match(error.stderr, /--judge, --require y --judge-model se utilizan con card; create recibe el contrato completo/);
    return true;
  });
});

test('card con plan sin opciones de judge no registra la clave judge', async t => {
  const spec = await registerCard(t);
  assert.equal(Object.hasOwn(spec, 'judge'), false);
});
