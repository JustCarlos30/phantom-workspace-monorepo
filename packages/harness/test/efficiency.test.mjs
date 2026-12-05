import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { trialContract, nativePrompt, summarizeUsage, summarizeResults } from '../evaluations/efficiency/protocol.mjs';
import { messageMetrics } from '../evaluations/efficiency/native.mjs';
import { fixture } from './helpers.mjs';
import { check } from '../src/checks.mjs';

test('comparación conserva especificación y presupuesto agregado entre modalidades', () => {
  const native = trialContract('/fixture', '/oracle', 'SPECIFICATION', 'native');
  const direct = trialContract('/fixture', '/oracle', 'SPECIFICATION', 'direct');
  const coordinated = trialContract('/fixture', '/oracle', 'SPECIFICATION', 'coordinated');
  assert.deepEqual(native, direct); assert.equal(coordinated.goal, native.goal);
  assert.deepEqual(coordinated.checks, native.checks); assert.deepEqual(coordinated.budget, native.budget);
  assert.equal(native.budget.maxRepairs, 0);
  assert.equal(coordinated.coordination.children.length, 2);
  assert.deepEqual(coordinated.coordination.children.flatMap(c => c.scope).sort(), native.scope.toSorted());
  assert.ok(coordinated.coordination.children.every(c => c.goal.startsWith(native.goal)));
  assert.match(nativePrompt(native), /SPECIFICATION/); assert.doesNotMatch(nativePrompt(native), /phantom_context|CONTEXTO INICIAL/);
});

test('los filtros Node separan exactamente los nueve checks API y siete checks aislados del cliente', async t => {
  const f = await fixture(t);
  const source = await readFile(new URL('../evaluations/catalog/repo/test/acceptance.test.mjs', import.meta.url), 'utf8');
  const names = [...source.matchAll(/^test\('([^']+)'/gm)].map(m => m[1]); assert.equal(names.length, 17);
  await writeFile(path.join(f.root, 'acceptance.test.mjs'), `import test from 'node:test';\n${names.map(name => `test(${JSON.stringify(name)},()=>{});`).join('\n')}\n`);
  const plan = trialContract(f.root, f.root, 'Test isolation', 'coordinated').coordination;
  for (const child of plan.children) {
    const spec = child.checks.find(c => c.name.startsWith('acceptance:'));
    const result = await check(f.root, spec);
    assert.equal(result.passed, true); assert.equal(result.tests.counts.passed, child.key === 'api' ? 9 : 7);
  }
});

test('consumo faltante no se convierte en cero; fallos cuentan en coste por entrega aceptada', () => {
  assert.equal(summarizeUsage([]).total, null);
  const usage = summarizeUsage([{ tokens: { total: 120, input: 80, output: 10, cache: { read: 30 } }, cost: 0 }]);
  assert.equal(usage.total, 120); assert.equal(usage.engineReportedCost, 0); assert.equal(usage.reasoning, null);
  const rows = [
    { variant: 'native', qualified: true, verifiedMs: 1000, assistantMessages: 2, toolCalls: 1, tokens: { ...usage, total: 100 } },
    { variant: 'native', qualified: false, verifiedMs: 3000, assistantMessages: 4, toolCalls: 3, tokens: { ...usage, total: 200 } },
    { variant: 'direct', qualified: false, verifiedMs: 5000, tokens: { total: null } },
  ];
  const [native, direct, coordinated] = summarizeResults(rows);
  assert.equal(native.tokensPerAccepted, 300); assert.equal(native.secondsPerAccepted, 4);
  assert.equal(native.meanTokens, 150); assert.equal(native.meanVerifiedSeconds, 2);
  assert.equal(native.monetaryCharge, null); assert.equal(direct.meanTokens, null); assert.equal(direct.tokensPerAccepted, null);
  assert.equal(coordinated.attempts, 0); assert.equal(coordinated.meanVerifiedSeconds, null);
});

test('métricas distinguen llamadas fallidas de primera edición efectiva', () => {
  const result = messageMetrics([
    { info: { role: 'user', model: { variant: 'medium' } }, parts: [] },
    { info: { role: 'assistant', providerID: 'openai', modelID: 'fixture' }, parts: [
      { type: 'tool', tool: 'edit', state: { status: 'error', time: { end: 5 } } },
      { type: 'tool', tool: 'edit', state: { status: 'completed', time: { end: 10 } } },
    ] },
  ]);
  assert.equal(result.toolCalls, 2); assert.equal(result.firstEditAt, 10);
  assert.deepEqual(result.observedVariants, ['medium']); assert.deepEqual(result.observedModels, ['openai/fixture']);
});
