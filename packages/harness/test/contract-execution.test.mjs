import test from 'node:test';
import assert from 'node:assert/strict';
import { contract } from '../src/contract.mjs';
import { declaredExecution } from '../src/communication.mjs';

const check = { name: 'aceptación', argv: ['node', '--test', 'test/example.test.mjs'] };
function input(lane = 'direct') {
  return {
    goal: ' Objetivo ', lane, workspace: '/tmp/phantom',
    scope: lane === 'inspect' ? [] : ['src/example.mjs'],
    checks: lane === 'inspect' ? [] : [check],
    ...(lane === 'coordinated' ? { coordination: { children: [
      { key: 'child', goal: 'Hijo', scope: ['src/example.mjs'], checks: [check] },
    ] } } : {}),
  };
}

for (const lane of ['direct', 'inspect', 'coordinated']) {
  test(`${lane}: acepta modelo y normaliza variante`, () => {
    const normalized = contract({ ...input(lane), model: 'provider/model', variant: ' medium ' });
    assert.equal(normalized.model, 'provider/model');
    assert.equal(normalized.variant, 'medium');
  });
}

test('hijo: conserva sus declaraciones sin heredar las del padre', () => {
  const raw = { ...input('coordinated'), model: 'parent/model', variant: 'high' };
  const child = raw.coordination.children[0];
  assert.equal(Object.hasOwn(contract(raw).coordination.children[0], 'model'), false);
  assert.equal(Object.hasOwn(contract(raw).coordination.children[0], 'variant'), false);
  child.model = 'child/model';
  child.variant = ' low ';
  const normalized = contract(raw).coordination.children[0];
  assert.equal(normalized.model, 'child/model');
  assert.equal(normalized.variant, 'low');
});

for (const [field, value, message] of [
  ['model', 'model', 'model requiere proveedor/modelo'],
  ['variant', '  ', 'variant requiere un string no vacío'],
  ['variant', 1, 'variant requiere un string no vacío'],
]) {
  for (const location of ['padre', 'hijo']) {
    test(`${location}: rechaza ${field} ${JSON.stringify(value)}`, () => {
      const raw = input(location === 'hijo' ? 'coordinated' : 'direct');
      const target = location === 'hijo' ? raw.coordination.children[0] : raw;
      target[field] = value;
      assert.throws(() => contract(raw), { message });
    });
  }
}

test('sin declaraciones conserva exactamente la normalización previa', () => {
  assert.deepEqual(contract(input()), {
    goal: 'Objetivo', lane: 'direct', workspace: '/tmp/phantom', scope: ['src/example.mjs'],
    checks: [{ ...check, kind: 'acceptance', ...(check.argv.includes('--test') ? { affected: true, affectedScope: ['src/example.mjs'] } : {}), cwd: '.', protect: [], timeoutMs: 30000, minPassedTests: 1 }],
    dependencies: [], budget: { timeoutMs: 180000, maxTurns: 8, maxTools: 40, maxRepairs: 0 },
  });
  for (const lane of ['inspect', 'coordinated']) {
    const normalized = contract(input(lane));
    assert.equal(Object.hasOwn(normalized, 'model'), false);
    assert.equal(Object.hasOwn(normalized, 'variant'), false);
  }
});

test('declaredExecution: contrato gana sobre options', () => {
  assert.deepEqual(declaredExecution({ model: 'contract/model', variant: 'high' },
    { model: 'cli/model', variant: 'low', other: true }),
  { model: 'contract/model', variant: 'high', other: true });
});

test('declaredExecution: ausencia conserva options, incluido undefined', () => {
  assert.deepEqual(declaredExecution({}, { model: undefined, variant: undefined }), { model: undefined, variant: undefined });
  assert.deepEqual(declaredExecution({}, { model: 'cli/model', variant: 'low' }), { model: 'cli/model', variant: 'low' });
  assert.deepEqual(declaredExecution({}), {});
  assert.deepEqual(declaredExecution({ model: 'contract/model' }, { variant: 'medium' }), { model: 'contract/model', variant: 'medium' });
});

test('declaredExecution: copia sin mutar argumentos', () => {
  const spec = Object.freeze({ model: 'contract/model', variant: 'high' });
  const options = Object.freeze({ model: 'cli/model', variant: 'low' });
  const resolved = declaredExecution(spec, options);
  assert.notStrictEqual(resolved, options);
  assert.deepEqual(spec, { model: 'contract/model', variant: 'high' });
  assert.deepEqual(options, { model: 'cli/model', variant: 'low' });
});

test('declaredExecution: herencia padre→hijo por campo', () => {
  const parent = declaredExecution({ model: 'parent/model', variant: 'high' }, { model: 'cli/model', variant: 'low' });
  assert.deepEqual(declaredExecution({}, parent), parent);
  assert.deepEqual(declaredExecution({ model: 'child/model' }, parent), { model: 'child/model', variant: 'high' });
  assert.deepEqual(declaredExecution({ variant: 'medium' }, parent), { model: 'parent/model', variant: 'medium' });
  assert.deepEqual(declaredExecution({ model: 'child/model', variant: 'medium' }, parent), { model: 'child/model', variant: 'medium' });
});

test('campos desconocidos siguen rechazándose arriba y en hijos', () => {
  assert.throws(() => contract({ ...input(), unknown: true }), /Campo de contrato desconocido: unknown/);
  const raw = input('coordinated');
  raw.coordination.children[0].unknown = true;
  assert.throws(() => contract(raw), /Campo de hijo desconocido: unknown/);
});
