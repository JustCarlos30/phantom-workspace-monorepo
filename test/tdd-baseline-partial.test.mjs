import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { check, evaluateCheckBaseline, evaluateCheckGrowth } from '../src/checks.mjs';

for (const finalCount of [5, 7]) {
  test(`base TDD con 4 pruebas exige 3 nuevas: final con ${finalCount}`, async t => {
    const { root } = await fixture(t);
    const spec = { name: 'partial TDD', kind: 'acceptance', cwd: '.', timeoutMs: 5000,
      argv: [process.execPath, '--test', 'partial.test.mjs'], minPassedTests: 5, minNewPassedTests: 3 };
    const suite = count => writeFile(path.join(root, 'partial.test.mjs'), `import test from 'node:test';\n${Array.from({ length: count }, (_, i) => `test('case-${i}', () => {});`).join('\n')}\n`);

    await suite(4);
    const baseline = [evaluateCheckBaseline(await check(root, spec), spec)];
    assert.equal(baseline[0].passed, false);
    assert.equal(baseline[0].error, 'insufficient_passing_tests');
    assert.equal(baseline[0].tests.counts.passed, 4);
    assert.equal(baseline[0].baselinePassedTests, 4);
    assert.equal(baseline[0].tddBaseline, true);

    await suite(finalCount);
    const final = await check(root, spec);
    assert.equal(final.passed, true, 'el final satisface minPassedTests');
    const result = evaluateCheckGrowth(final, spec, baseline);
    assert.equal(result.tests.counts.passed, finalCount);
    assert.equal(result.tests.baselinePassedTests, 4);
    assert.equal(result.tests.minNewPassedTests, 3);
    assert.equal(result.passed, finalCount === 7);
    assert.equal(result.tests.passed, finalCount === 7);
    assert.equal(result.error, finalCount === 7 ? null : 'insufficient_new_tests');
    assert.equal(result.tests.error, finalCount === 7 ? null : 'insufficient_new_tests');
  });
}
