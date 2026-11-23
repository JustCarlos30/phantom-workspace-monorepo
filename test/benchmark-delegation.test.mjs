import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { parseArgs, assertOutsideProject, rotate, tokensOf, rowProblems, isValid, summarize, renderReport, evaluateSharedOracle, evaluateRetryOracle,
  sharedDocument, units, mean, LIMITS, MAX_REPETITIONS, METRIC_FIELDS } from '../scripts/benchmark-delegation.mjs';

// Solo lógica pura: ningún test lanza motores, proveedores ni worktrees; la medición real la ejecuta el script.
const row = (overrides = {}) => ({ scenario: 'shared-context', arm: 'native', repetition: 1, status: 'completed', success: true, reason: null,
  oracle: { passed: true, violations: [] }, cleanupError: null, wallMs: 100, requests: 4, turns: 4, tools: 4, reads: 2, fixtureReads: 2, promptBytes: 1000,
  tokensReported: 300, checkExecutions: 3, childrenExecuted: null, childrenReused: null, ...overrides });

test('parseArgs aplica valores por defecto y acepta flags válidos', () => {
  assert.deepEqual(parseArgs([]), { repetitions: 1, out: null, scenarios: ['shared-context', 'accepted-retry'] });
  const parsed = parseArgs(['--repetitions', String(MAX_REPETITIONS), '--out', '/tmp/x', '--scenarios', 'accepted-retry']);
  assert.deepEqual(parsed, { repetitions: MAX_REPETITIONS, out: '/tmp/x', scenarios: ['accepted-retry'] });
});

test('parseArgs rechaza repeticiones fuera de rango, flags desconocidos o repetidos y valores ausentes', () => {
  for (const bad of ['0', '-1', '1.5', 'abc', String(MAX_REPETITIONS + 1), '99999999999999999999', '']) assert.throws(() => parseArgs(['--repetitions', bad]), /repetitions|valor/, bad);
  assert.throws(() => parseArgs(['--model', 'x']), /Flag desconocido/);
  assert.throws(() => parseArgs(['--repetitions', '1', '--repetitions', '2']), /repetido/);
  assert.throws(() => parseArgs(['--repetitions']), /Falta el valor/);
  assert.throws(() => parseArgs(['--out', '--repetitions']), /Falta el valor/);
  assert.throws(() => parseArgs(['--scenarios', 'nope']), /scenarios/);
  assert.throws(() => parseArgs(['--scenarios', 'shared-context,shared-context']), /scenarios/);
});

test('assertOutsideProject exige una salida fuera del repositorio y rotate cambia el orden por repetición', () => {
  const project = path.resolve('/srv/project');
  assert.throws(() => assertOutsideProject(project, project), /fuera del repositorio/);
  assert.throws(() => assertOutsideProject(path.join(project, '.phantom/out'), project), /fuera del repositorio/);
  assert.doesNotThrow(() => assertOutsideProject('/tmp/phantom-delegation-benchmark-x', project));
  const arms = ['native', 'harness-plain', 'harness-context'];
  assert.deepEqual(rotate(arms, 1), arms);
  assert.deepEqual(rotate(arms, 2), ['harness-plain', 'harness-context', 'native']);
  assert.deepEqual(rotate(arms, 4), arms);
  assert.deepEqual(arms, ['native', 'harness-plain', 'harness-context']);
});

test('tokensOf y mean devuelven null ante datos ausentes en lugar de cero inferido', () => {
  assert.equal(tokensOf([]), null); assert.equal(tokensOf(undefined), null);
  assert.equal(tokensOf([{ tokens: { input: 10, output: 5 } }, { tokens: { input: 7, output: 1, reasoning: 2 } }]), 25);
  assert.equal(tokensOf([{ tokens: { input: 10, output: 5 } }, { tokens: null }]), null);
  assert.equal(mean([]), null); assert.equal(mean([1, null]), null); assert.equal(mean([2, 4]), 3);
});

test('rowProblems detecta métricas incoherentes y distingue null de dato ausente', () => {
  assert.deepEqual(rowProblems(row()), []);
  assert.deepEqual(rowProblems(row({ reads: null, tokensReported: null })), []);
  const { reads, ...missing } = row();
  assert.match(rowProblems(missing).join(';'), /reads ausente/);
  assert.match(rowProblems(row({ wallMs: -1 })).join(';'), /wallMs/);
  assert.match(rowProblems(row({ turns: 5 })).join(';'), /turnos del motor/);
  assert.match(rowProblems(row({ fixtureReads: 3 })).join(';'), /lecturas del motor/);
  assert.match(rowProblems(row({ childrenExecuted: 2 })).join(';'), /native no tiene hijos/);
  assert.match(rowProblems(row({ oracle: { passed: false, violations: ['x'] } })).join(';'), /sin oracle/);
  assert.equal(isValid(row()), true);
  assert.equal(isValid(row({ cleanupError: 'proveedor: fallo' })), false);
});

test('summarize conserva fallos, compara solo pares válidos y propaga nulos', () => {
  const harness = (arm, repetition, overrides = {}) => row({ arm, repetition, childrenExecuted: 2, childrenReused: 0, ...overrides });
  const rows = [
    row({ repetition: 1, wallMs: 100 }), harness('harness-plain', 1, { wallMs: 150 }), harness('harness-context', 1, { wallMs: 120, reads: 0, fixtureReads: 0 }),
    row({ repetition: 2, wallMs: 110, success: false, status: 'failed', reason: 'native roto', oracle: { passed: false, violations: ['resultado'] } }),
    harness('harness-plain', 2, { wallMs: 160, tokensReported: null }), harness('harness-context', 2, { wallMs: 130, reads: 0, fixtureReads: 0 }),
  ];
  const summary = summarize(rows, { repetitions: 2 });
  assert.equal(summary.scenarios['shared-context'].byArm.native.valid, 1);
  assert.equal(summary.scenarios['shared-context'].byArm.native.failed, 1);
  assert.equal(summary.failures.length, 1); assert.equal(summary.failures[0].arm, 'native'); assert.equal(summary.failures[0].reason, 'native roto');
  assert.deepEqual(summary.failures[0].oracleViolations, ['resultado']);
  const byLabel = Object.fromEntries(summary.comparisons.map(item => [`${item.a}|${item.b}`, item]));
  assert.deepEqual(byLabel['harness-plain|native'].pairedRepetitions, [1]);
  assert.equal(byLabel['harness-plain|native'].delta.wallMs, 50);
  assert.deepEqual(byLabel['harness-context|harness-plain'].pairedRepetitions, [1, 2]);
  assert.equal(byLabel['harness-context|harness-plain'].delta.wallMs, -30);
  assert.equal(byLabel['harness-context|harness-plain'].delta.tokensReported, null, 'un dato nulo en un par produce null, no un cero');
  assert.equal(summary.scenarios['shared-context'].byArm['harness-plain'].means.tokensReported, null);
  assert.equal(summary.scenarios['shared-context'].byArm.native.means.childrenExecuted, null);
  assert.equal(summary.rows.length, rows.length);
  for (const field of METRIC_FIELDS) assert.ok(field in summary.scenarios['shared-context'].byArm.native.means);
});

test('el oracle compartido y el de reintento rechazan trabajo redundante y estados inválidos', () => {
  const state = { head: 'abc', staged: [], modified: units.map(unit => unit.file), untracked: [], docSha: 'doc' };
  const ok = { status: 'completed', correct: true, before: state, after: state, deliveredUnits: [], expectContext: false };
  assert.deepEqual(evaluateSharedOracle(ok), []);
  assert.match(evaluateSharedOracle({ ...ok, correct: false }).join(';'), /aserción externa/);
  assert.match(evaluateSharedOracle({ ...ok, after: { ...state, head: 'def' } }).join(';'), /HEAD/);
  assert.match(evaluateSharedOracle({ ...ok, after: { ...state, staged: ['alpha.mjs'] } }).join(';'), /índice/);
  assert.match(evaluateSharedOracle({ ...ok, after: { ...state, docSha: 'otro' } }).join(';'), /fuente común/);
  assert.match(evaluateSharedOracle({ ...ok, expectContext: true }).join(';'), /entrega de contexto inesperada/);
  assert.match(evaluateSharedOracle({ ...ok, leakedEngines: ['123'] }).join(';'), /procesos de motor vivos/);
  const attempt1 = { status: 'blocked', requests: { alpha: 2, beta: 2 }, childStatus: { alpha: 'completed', beta: 'blocked' }, acceptedKeys: ['alpha'], reusedKeys: [], startedKeys: ['alpha', 'beta'] };
  const attempt2 = { status: 'completed', requests: { alpha: 0, beta: 2 }, childStatus: { alpha: 'completed', beta: 'completed' }, acceptedKeys: ['alpha', 'beta'], reusedKeys: ['alpha'], startedKeys: ['beta'],
    turns: 2, reportKeys: ['beta', 'beta'], usageReusedKeys: ['alpha'], historyRuns: 1 };
  const evidence = { attempt1, attempt2, alphaChildRuns: 1, final: { correct: true, headSame: true, staged: [], modified: units.map(unit => unit.file), integrationPassed: true, publicationPassed: true } };
  assert.deepEqual(evaluateRetryOracle(evidence), []);
  assert.match(evaluateRetryOracle({ ...evidence, attempt2: { ...attempt2, requests: { alpha: 1, beta: 2 } } }).join(';'), /alpha recibió 1 llamadas/);
  assert.match(evaluateRetryOracle({ ...evidence, attempt2: { ...attempt2, reportKeys: ['alpha', 'beta'] } }).join(';'), /solo reportes de beta/);
  assert.match(evaluateRetryOracle({ ...evidence, attempt2: { ...attempt2, historyRuns: 0 } }).join(';'), /usage\.history/);
  assert.match(evaluateRetryOracle({ ...evidence, attempt1: { ...attempt1, status: 'completed' } }).join(';'), /primer intento debía bloquearse/);
  assert.match(evaluateRetryOracle({ ...evidence, alphaChildRuns: 2 }).join(';'), /intentos propios/);
  assert.match(evaluateRetryOracle({ ...evidence, attempt2: null }).join(';'), /no ejecutado/);
});

test('el documento común cabe en el límite de una fuente y el reporte declara los límites del fixture', () => {
  const body = sharedDocument();
  assert.ok(Buffer.byteLength(body) > 2000 && Buffer.byteLength(body) < 8192);
  for (const unit of units) assert.match(body, new RegExp(`\\| ${unit.key} \\| ${unit.constant} \\| ${unit.value} \\|`));
  const summary = summarize([row({ arm: 'native', tokensReported: null }), row({ arm: 'harness-plain', childrenExecuted: 2, childrenReused: 0 }),
    row({ scenario: 'accepted-retry', arm: 'harness-retry', childrenExecuted: 3, childrenReused: 1, success: false, status: 'failed', reason: 'beta no falló', oracle: { passed: false, violations: ['x'] } })], { mode: 'fixture' });
  const report = renderReport(summary);
  for (const limit of LIMITS) assert.ok(report.includes(limit));
  assert.match(report, /SINTÉTICOS/); assert.match(report, /ni latencia|latencia de un proveedor real/); assert.match(report, /factura/);
  assert.match(report, /n\/d/); assert.match(report, /## Fallos/); assert.match(report, /beta no falló/); assert.match(report, /accepted-retry/);
  assert.doesNotMatch(report, /ahorro de \d/);
});
