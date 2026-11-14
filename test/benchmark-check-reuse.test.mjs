import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, summarize, renderReport } from '../scripts/benchmark-check-reuse.mjs';

test('parseArgs defaults to deterministic fixture and two repetitions', () => {
  assert.deepEqual(parseArgs([]), { model: null, variant: undefined, repetitions: 2, suiteMs: 2000, baselineRef: 'main',
    arms: ['native', 'harness-main', 'harness-nocache', 'harness-cache'], out: null });
  assert.equal(parseArgs(['--model', 'openai/gpt-6.1-sol']).repetitions, 1);
});

test('parseArgs accepts all flags and rejects invalid arguments', () => {
  assert.deepEqual(parseArgs(['--model', 'openai/gpt-6.1-sol', '--variant', 'medium', '--repetitions', '3', '--suite-ms', '0',
    '--baseline-ref', 'abc123', '--arms', 'harness-cache,native', '--out', '/tmp/reuse']), {
    model: 'openai/gpt-6.1-sol', variant: 'medium', repetitions: 3, suiteMs: 0, baselineRef: 'abc123', arms: ['harness-cache', 'native'], out: '/tmp/reuse',
  });
  for (const argv of [['--repetitions', '0'], ['--repetitions', '1.5'], ['--suite-ms', '-1'], ['--arms', 'unknown'],
    ['--arms', 'native,native'], ['--out'], ['--other', 'x'], ['--variant', 'medium'], ['--model', 'invalid']]) {
    assert.throws(() => parseArgs(argv));
  }
});

const row = (arm, repetition, wallMs, suiteExecutions, extra = {}) => ({ arm, repetition, status: 'completed', corrected: true,
  wallMs, suiteExecutions, acceptanceExecutions: 6, cacheHits: 2, tokensReported: 720, turns: 6, tools: 3, phases: { preflight: wallMs / 2 }, ...extra });
const rows = [
  row('harness-cache', 1, 100, 4), row('harness-cache', 2, 120, 4),
  row('harness-main', 1, 200, 9), row('harness-main', 2, 240, 9),
  row('harness-nocache', 1, 160, 6), row('harness-nocache', 2, 180, 6),
  row('native', 1, 80, 3), row('native', 2, 10, 1, { status: 'failed', corrected: false, reason: 'engine failed' }),
];

test('summarize computes means, paired deltas and suite executions saved, retaining failures', () => {
  const summary = summarize(rows);
  assert.equal(summary.byArm['harness-cache'].means.wallMs, 110);
  assert.equal(summary.byArm['harness-cache'].meanPhases.preflight, 55);
  assert.equal(summary.byArm['harness-cache'].means.tokensReported, 720);
  assert.equal(summary.byArm.native.failed, 1);
  assert.equal(summary.byArm.native.means.wallMs, 80);
  assert.equal(summary.deltas['harness-main'].cacheMinusBaseline.wallMs, -110);
  assert.equal(summary.deltas['harness-main'].suiteExecutionsSaved, 10);
  assert.equal(summary.deltas['harness-nocache'].cacheMinusBaseline.wallMs, -60);
  assert.equal(summary.deltas['harness-nocache'].suiteExecutionsSaved, 4);
  assert.equal(summary.deltas.native.pairedChains, 1);
  assert.equal(summary.deltas.native.cacheMinusBaseline.wallMs, 20);
  assert.equal(summary.deltas.native.suiteExecutionsSaved, -1);
  assert.equal(summary.rows.length, 8);
  assert.deepEqual(rows[7].status, 'failed');
});

test('summarize keeps missing metrics and unpaired or failed-only comparisons unavailable', () => {
  const summary = summarize([row('native', 1, 10, 0, { status: 'failed' }), row('harness-cache', 2, 20, 4, { tokensReported: null })]);
  assert.equal(summary.byArm.native.means.wallMs, null);
  assert.equal(summary.byArm['harness-cache'].means.tokensReported, null);
  assert.equal(summary.deltas.native.pairedChains, 0);
  assert.equal(summary.deltas.native.suiteExecutionsSaved, null);
  const missing = summarize([row('native', 1, 10, null), row('harness-cache', 1, 20, 4)]);
  assert.equal(missing.deltas.native.suiteExecutionsSaved, null);
  assert.deepEqual(summarize([]).byArm, {});
});

test('renderReport contains comparison table, method, failures and Límites', () => {
  const report = renderReport(summarize(rows));
  assert.match(report, /\| Brazo \|/);
  assert.match(report, /\| harness-cache \| 2\/2 \| 110\.0 \|/);
  assert.match(report, /## Método/);
  assert.match(report, /## Límites/);
  assert.match(report, /suite simulada/);
  assert.match(report, /caché del proveedor/);
  assert.match(report, /No acredita ahorro monetario/);
  assert.match(report, /engine failed/);
});
