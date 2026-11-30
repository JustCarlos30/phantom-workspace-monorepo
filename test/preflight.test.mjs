import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.mjs';
import { baselineProblem } from '../src/preflight.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const passing = "import test from 'node:test';\ntest('uno', () => {});\n";

async function create(f, spec, ...extra) {
  const file = path.join(f.home, 'contrato.json');
  await writeFile(file, JSON.stringify(spec));
  const r = spawnSync(process.execPath, [cli, 'create', file, '--data', path.join(f.home, 'state'), ...extra], { encoding: 'utf8', timeout: 90000 });
  return { ...r, tasks: spawnSync(process.execPath, [cli, 'list', '--data', path.join(f.home, 'state')], { encoding: 'utf8' }).stdout };
}
const count = out => (out.match(/task_/g) ?? []).length;
const withChecks = (f, checks) => ({ ...f.spec, checks });
const node = (name, argv, extra = {}) => ({ name, kind: 'regression', argv: [process.execPath, ...argv], ...extra });

test('contrato válido con --validate registra', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  const r = await create(f, f.spec, '--validate');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(count(r.tasks) > 0);
});

test('minPassedTests mayor que la base no registra', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.root, 'one.test.mjs'), passing);
  const r = await create(f, withChecks(f, [node('uno', ['--test', 'one.test.mjs'], { minPassedTests: 5 })]), '--validate');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Validación de contrato: Las comprobaciones no acreditan pruebas suficientes/);
  assert.match(r.stderr, /- uno:/);
  assert.equal(count(r.tasks), 0);
});

test('un check de regresión que ya falla no registra', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  const r = await create(f, withChecks(f, [node('roto', ['-e', 'process.exit(1)'])]), '--validate');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Validación de contrato: .*(regresión previa|no ejecutable)/);
  assert.equal(count(r.tasks), 0);
});

test('un check que escribe en el workspace no registra', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  const r = await create(f, withChecks(f, [node('escribe', ['-e', "require('node:fs').writeFileSync('efecto.txt', 'x')"])]), '--validate');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /modificaron el workspace/);
  assert.equal(count(r.tasks), 0);
});

test('un check TDD sobre un test inexistente sí registra', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  const spec = { ...f.spec, scope: ['new.test.mjs'], checks: [{ name: 'tdd', kind: 'acceptance', argv: [process.execPath, '--test', 'new.test.mjs'], minNewPassedTests: 1 }] };
  const r = await create(f, spec, '--validate');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(count(r.tasks) > 0);
});

test('la ayuda documenta create --validate y --supersedes en la columna de create', () => {
  const r = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.split('\n');
  const createLines = lines.filter(l => l.startsWith('  create '));
  assert.equal(createLines.length, 1);
  assert.ok(!lines.some(l => l.includes('IDSustituir')));
  const col = createLines[0].indexOf('Registrar');
  assert.ok(col > 0);
  const validate = lines.find(l => l.startsWith('       [--validate]'));
  const supersedes = lines.find(l => l.startsWith('       [--supersedes ID]'));
  assert.ok(validate && supersedes);
  assert.equal(validate.indexOf('Correr'), col);
  assert.equal(supersedes.indexOf('Sustituir'), col);
});

test('baselineProblem reproduce los cuatro mensajes en orden', () => {
  const checks = [{ kind: 'regression' }];
  assert.match(baselineProblem([{ name: 'a', passed: false, error: 'process_guard: x' }], checks), /^El verificador no terminó de forma controlada: process_guard: x$/);
  assert.match(baselineProblem([{ name: 'a', passed: false, error: 'missing_test_report' }], checks), /no acreditan pruebas suficientes/);
  assert.equal(baselineProblem([{ name: 'a', passed: false, error: 'timeout' }], checks),
    'Check inicial no ejecutable (a): timeout; revisa comando, entorno y timeout en baseline-checks.json');
  assert.equal(baselineProblem([{ name: 'a', passed: false, error: 'test_failures' }], checks), 'Hay una regresión previa al cambio; consulta baseline-checks.json');
  assert.equal(baselineProblem([{ name: 'a', passed: true }], checks), null);
  assert.equal(baselineProblem([{ name: 'a', passed: false, error: 'missing_test_report', tddBaseline: true }], [{ kind: 'acceptance' }]), null);
});
