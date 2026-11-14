import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, summarize, renderReport } from '../scripts/benchmark-compaction.mjs';

test('parseArgs usa fixture, ambos escenarios y una repetición por defecto', () => {
  assert.deepEqual(parseArgs([]), { model: null, variant: undefined, repetitions: 1, scenarios: ['big-read', 'long-session'],
    arms: ['native', 'harness-main', 'harness-compactor'], out: null, baselineRef: 'main', contextLimit: 24000, requireAnchored: false });
  assert.equal(parseArgs(['--model', 'openai/gpt-6.1-sol']).repetitions, 1);
});

test('parseArgs acepta configuración fixture y live', () => {
  assert.deepEqual(parseArgs(['--scenarios', 'long-session', '--arms', 'harness-compactor,native', '--context-limit', '16000',
    '--require-anchored', '--baseline-ref', '40e27ac', '--out', '/tmp/compaction', '--repetitions', '3']), {
    model: null, variant: undefined, repetitions: 3, scenarios: ['long-session'], arms: ['harness-compactor', 'native'], out: '/tmp/compaction',
    baselineRef: '40e27ac', contextLimit: 16000, requireAnchored: true,
  });
  assert.equal(parseArgs(['--model', 'openai/gpt-6.1-sol', '--variant', 'medium']).variant, 'medium');
});

test('parseArgs rechaza flags, selecciones y números inválidos', () => {
  for (const argv of [['--other', 'x'], ['--out'], ['--out', '--arms'], ['--variant', 'medium'], ['--model', 'invalid'],
    ['--repetitions', '0'], ['--repetitions', '1.5'], ['--repetitions', '9007199254740992'], ['--context-limit', '2048'],
    ['--context-limit', '-1'], ['--model', 'openai/model', '--context-limit', '24000'], ['--arms', 'unknown'],
    ['--arms', 'native,native'], ['--scenarios', 'big-read,big-read'], ['--scenarios', 'unknown'], ['--arms', ''],
    ['--require-anchored', 'false']]) assert.throws(() => parseArgs(argv), JSON.stringify(argv));
});

const row = (scenario, arm, repetition, wallMs, extra = {}) => ({ scenario, arm, repetition, status: 'completed', corrected: true,
  wallMs, promptBytesTotal: wallMs * 10, tokensReported: wallMs * 2, turns: 10, tools: 8, ...extra });
const rows = [row('big-read', 'harness-compactor', 1, 100), row('big-read', 'harness-compactor', 2, 120),
  row('big-read', 'harness-main', 1, 200), row('big-read', 'harness-main', 2, 240),
  row('big-read', 'native', 1, 80), row('big-read', 'native', 2, 10, { status: 'failed', reason: 'engine failed' }),
  row('long-session', 'harness-compactor', 1, 300), row('long-session', 'native', 1, 500)];

test('summarize calcula medias solo de filas exitosas y conserva fallos', () => {
  const summary = summarize([...rows, row('big-read', 'harness-compactor', 3, 9000, { corrected: false })]);
  assert.equal(summary.byScenario['big-read']['harness-compactor'].means.wallMs, 110);
  assert.equal(summary.byScenario['big-read']['harness-compactor'].failed, 1);
  assert.equal(summary.byScenario['big-read'].native.means.wallMs, 80);
  assert.equal(summary.byScenario['big-read'].native.failed, 1);
  assert.equal(summary.byScenario['long-session'].native.means.wallMs, 500);
  assert.equal(summary.rows.length, 9);
});

test('summarize empareja deltas por escenario y repetición', () => {
  const summary = summarize([...rows, row('big-read', 'native', 9, 10000)]);
  const main = summary.deltas['big-read']['harness-main'];
  assert.equal(main.pairedRows, 2);
  assert.deepEqual(main.compactorMinusBaseline, { promptBytesTotal: -1100, tokensReported: -220, wallMs: -110, turns: 0 });
  assert.equal(summary.deltas['big-read'].native.pairedRows, 1);
  assert.equal(summary.deltas['big-read'].native.compactorMinusBaseline.wallMs, 20);
  assert.equal(summary.deltas['long-session'].native.compactorMinusBaseline.wallMs, -200);
});

test('summarize conserva n/d para datos ausentes, grupos fallidos y pares ausentes', () => {
  const summary = summarize([row('big-read', 'native', 1, 10, { status: 'failed' }),
    row('long-session', 'harness-compactor', 1, 20, { tokensReported: null }),
    row('long-session', 'native', 1, 30, { promptBytesTotal: undefined })]);
  assert.equal(summary.byScenario['big-read'].native.means.wallMs, null);
  assert.equal(summary.byScenario['long-session']['harness-compactor'].means.tokensReported, null);
  assert.equal(summary.deltas['long-session'].native.compactorMinusBaseline.tokensReported, null);
  assert.equal(summary.deltas['long-session'].native.compactorMinusBaseline.promptBytesTotal, null);
  assert.equal(summary.deltas['big-read']['harness-main'].pairedRows, 0);
  assert.equal(summary.deltas['big-read']['harness-main'].compactorMinusBaseline.wallMs, null);
  assert.deepEqual(summarize([]), { rows: [], byScenario: {}, deltas: {} });
});

test('renderReport incluye tabla, deltas, configuración, fallos, método y límites', () => {
  const report = renderReport({ ...summarize(rows), configuration: { mode: 'fixture' } });
  assert.match(report, /\| Escenario \| Brazo \|/);
  assert.match(report, /\| big-read \| harness-compactor \| 2\/2 \| 1100\.0 \| 220\.0 \| 110\.0 \|/);
  for (const section of ['Deltas observados', 'Método', 'Configuración', 'Fallos', 'Límites']) assert.ok(report.includes(`## ${section}`));
  assert.match(report, /engine failed/);
  assert.match(report, /"mode": "fixture"/);
  assert.match(report, /fixture no mide razonamiento/);
  assert.match(report, /usage ≠ factura/);
  assert.match(report, /mitad de archivo y obligar a grep/);
  assert.match(report, /n\/d/);
  assert.match(renderReport(summarize([])), /Ningún fallo registrado/);
});
