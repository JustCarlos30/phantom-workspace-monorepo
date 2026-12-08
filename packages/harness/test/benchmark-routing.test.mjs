import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { CASES, caseById } from '../evaluations/routing/cases.mjs';
import { prepareWorkspace, applySolution, changedFiles, outsideScope, runVisibleChecks, runOracle, solutionDir } from '../evaluations/routing/protocol.mjs';
import { lintContract } from '../src/contract.mjs';
import { priceTable } from '../src/pricing.mjs';
import {
  ARMS, DEFAULTS, FIXED_MODEL, parseArgs, rotate, planRuns, assertPlanWithinLimit, assertOutsideProject, buildSteps, buildContract, armAPrompt, loadModels, formatDryRun, runPaths,
  parseHarnessResult, parseClaudeResult, summarizeUsage, listCostOfReports, isFalseAccept, executeRun, runBenchmark, summarize, renderSummary, TASK_ID_PLACEHOLDER, shellLine,
} from '../scripts/benchmark-routing.mjs';

// Ningún test lanza modelos reales: los ejecutores son falsos y simulan claude/phantom aplicando la solución de referencia (o no) al workspace.
const ANSWER = 'src/billing/late-fee.mjs | lateFee | 42,00';
// CLI falsas y propias de los tests: no dependen de dónde esté el checkout ni de que exista el worktree de línea base.
const BASELINE_CLI = '/fake/phantom-baseline/packages/harness/bin/phantom.mjs', ROUTING_CLI = '/fake/phantom-routing/packages/harness/bin/phantom.mjs';
const scratch = async t => { const dir = await mkdtemp(path.join(tmpdir(), 'phantom-routing-test-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const models = await loadModels();
const prices = priceTable(models.doc);
const base = (overrides = {}) => ({ out: '/tmp/x', cases: ['1'], arms: [...ARMS], reps: 1, dryRun: false, timeoutMs: 60000, maxRuns: 20, claudeBin: 'claude', baselineCli: BASELINE_CLI, routingCli: ROUTING_CLI, ...overrides });

const haikuReport = { messageId: 'm1', model: 'claude-haiku-5-5', provider: 'claude-code', tokens: { input: 1000, output: 200, cache: { read: 5000, write: 300 } }, cost: null };
const sonnetReport = { messageId: 'm2', model: 'claude-sonnet-5-5', provider: 'claude-code', tokens: { input: 2000, output: 400, cache: { read: 10000, write: 600 } }, cost: null };
const harnessJson = ({ status = 'completed', models: used = ['claude-code/haiku'], reports = [haikuReport], events, answer, extra = {} } = {}) => ({
  task: { id: 'task_1', status, ...(status === 'completed' ? {} : { reason: 'Comprobaciones fallidas' }) },
  run: { id: 'run_1', status, requestedModel: used[0], finalModel: used.at(-1), models: used.map((model, round) => ({ round, rung: round, model, variant: 'medium', tokens: 10 })), repairs: 0, escalations: used.length - 1,
    usage: { source: 'claude_code_stream_usage', reports, estimatedCost: 0.01 }, result: { summary: answer ?? 'Listo' }, ...extra },
  events,
});
const claudeJson = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, result: 'Hecho', num_turns: 5, total_cost_usd: 0.05,
  usage: { input_tokens: 10, output_tokens: 300, cache_read_input_tokens: 7000, cache_creation_input_tokens: 900 },
  modelUsage: { 'claude-sonnet-5-5': { inputTokens: 10, outputTokens: 300, cacheReadInputTokens: 7000, cacheCreationInputTokens: 900, costUSD: 0.05 } }, ...extra });

/** Ejecutor falso: `onStep(call, caseDef)` decide qué responde y si aplica la solución; registra cada llamada. */
function fakeProcess({ solve = true, handler } = {}) {
  const calls = [];
  const runProcess = async call => {
    calls.push(call);
    const custom = await handler?.(call, calls);
    if (custom) return { stdout: '', stderr: '', timedOut: false, durationMs: 5, code: 0, ...custom };
    const caseDef = CASES.find(item => call.cwd.includes(`/runs/${item.id}-`));
    const verb = call.argv[0] === 'claude' ? 'claude' : call.argv[2];
    if (verb === 'create') return { stdout: JSON.stringify({ id: 'task_1', status: 'ready' }), stderr: '', code: 0, timedOut: false, durationMs: 3 };
    if (verb === 'events' || verb === 'show') return { stdout: verb === 'events' ? '[]' : JSON.stringify({ id: 'task_1', status: 'completed', run: null }), stderr: '', code: 0, timedOut: false, durationMs: 3 };
    if (solve) await (caseDef.answer ? Promise.resolve() : applySolution(caseDef, call.cwd));
    const stdout = verb === 'claude' ? JSON.stringify(claudeJson({ result: caseDef.answer ? ANSWER : 'Hecho' })) : JSON.stringify(harnessJson({ answer: caseDef.answer ? ANSWER : undefined }));
    return { stdout, stderr: '', code: 0, timedOut: false, durationMs: 40 };
  };
  return { runProcess, calls };
}

// ---------- argumentos, plan y rotación ----------
test('parseArgs aplica valores por defecto, exige --out y valida casos, brazos y límites', () => {
  const parsed = parseArgs(['--out', '/tmp/o']);
  assert.deepEqual([parsed.cases, parsed.arms, parsed.reps, parsed.dryRun, parsed.maxRuns], [['1', '2', '3', '4', '5a', '5b'], ['A', 'B', 'C'], 1, false, DEFAULTS.maxRuns]);
  assert.deepEqual(parseArgs(['--out', '/tmp/o', '--cases', '2,5a', '--arms', 'C,A', '--reps', '3', '--dry-run', '--timeout-ms', '5000', '--max-runs', '7']),
    { ...parsed, out: '/tmp/o', cases: ['2', '5a'], arms: ['C', 'A'], reps: 3, dryRun: true, timeoutMs: 5000, maxRuns: 7 });
  assert.throws(() => parseArgs([]), /--out DIR es obligatorio/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--cases', '9']), /--cases admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--cases', '1,1']), /--cases admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--arms', 'D']), /--arms admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--reps', '0']), /--reps requiere/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--reps', '1.5']), /--reps requiere/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--max-runs']), /Falta el valor/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--model', 'x']), /Flag desconocido/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--out', '/tmp/p']), /Flag repetido/);
  assert.throws(() => assertOutsideProject(path.join(path.resolve('.'), 'out')), /fuera del repositorio/);
});

test('la rotación cambia el orden de brazos entre casos y repeticiones y cada celda lleva todos los brazos una vez', () => {
  assert.deepEqual(rotate(['A', 'B', 'C'], 0), ['A', 'B', 'C']);
  assert.deepEqual(rotate(['A', 'B', 'C'], 1), ['B', 'C', 'A']);
  assert.deepEqual(rotate(['A', 'B', 'C'], 5), ['C', 'A', 'B']);
  const plan = planRuns({ cases: ['1', '2', '3', '4', '5a', '5b'], arms: ['A', 'B', 'C'], reps: 2 });
  assert.equal(plan.length, 36);
  assert.deepEqual(plan.map(item => item.index), plan.map((_, i) => i));
  assert.equal(new Set(plan.map(item => item.id)).size, 36);
  const firstArm = (caseId, rep) => plan.find(item => item.caseId === caseId && item.rep === rep).arm;
  assert.deepEqual(['1', '2', '3', '4'].map(id => firstArm(id, 1)), ['A', 'B', 'C', 'A']);
  assert.deepEqual(['1', '2', '3'].map(id => firstArm(id, 2)), ['B', 'C', 'A'], 'la repetición 2 desplaza la rotación');
  for (const caseId of ['1', '2', '3', '4', '5a', '5b']) for (const rep of [1, 2]) assert.deepEqual(plan.filter(item => item.caseId === caseId && item.rep === rep).map(item => item.arm).sort(), ['A', 'B', 'C']);
  assert.deepEqual(plan.slice(0, 3).map(item => item.id), ['1-A-r1', '1-B-r1', '1-C-r1']);
  assert.deepEqual(planRuns({ cases: ['1', '2'], arms: ['B', 'C'], reps: 1 }).map(item => item.id), ['1-B-r1', '1-C-r1', '2-C-r1', '2-B-r1']);
});

test('--max-runs aborta antes de crear nada ni lanzar procesos', async t => {
  const plan = planRuns({ cases: ['1', '2'], arms: ['A', 'B', 'C'], reps: 2 });
  assert.throws(() => assertPlanWithinLimit(plan, 11), /12 ejecuciones.*--max-runs 11/);
  assert.doesNotThrow(() => assertPlanWithinLimit(plan, 12));
  const out = path.join(await scratch(t), 'salida'), { runProcess, calls } = fakeProcess();
  await assert.rejects(runBenchmark(base({ out, cases: ['1', '2'], reps: 2, maxRuns: 5 }), { runProcess, models, log: () => {} }), /supera --max-runs 5/);
  assert.equal(calls.length, 0);
  assert.equal(existsSync(out), false);
});

// ---------- comandos y contratos ----------
test('--dry-run imprime los comandos exactos de cada brazo sin ejecutar ni escribir nada', async t => {
  const out = path.join(await scratch(t), 'salida'), { runProcess, calls } = fakeProcess(), lines = [];
  await runBenchmark(base({ out, cases: ['1', '2', '3', '4', '5a', '5b'], dryRun: true, maxRuns: 18 }), { runProcess, models, log: line => lines.push(line) });
  assert.equal(calls.length, 0);
  assert.equal(existsSync(out), false);
  const text = lines.join('\n');
  assert.match(text, /Plan de 18 ejecuciones/);
  assert.equal([...text.matchAll(/^\$ \(cd .*claude -p --model sonnet --effort medium --output-format json /gm)].length, 6, 'A: una invocación de claude por caso');
  assert.match(text, /--no-session-persistence --permission-mode dontAsk --setting-sources '' --settings '\{\}' --strict-mcp-config --disable-slash-commands/);
  const b = text.split('\n').filter(line => line.startsWith('$') && line.includes(BASELINE_CLI)), c = text.split('\n').filter(line => line.startsWith('$') && line.includes(ROUTING_CLI));
  assert.equal(b.length, 9, 'B: do/inspect o create+run según el caso');
  assert.equal(c.length, 9);
  assert.ok(b.filter(line => !line.includes(' create ')).every(line => line.includes('--model claude-code/sonnet --variant medium')), 'B fija el modelo');
  assert.ok(c.every(line => !line.includes('--model') && !line.includes('--variant')), 'C no fija modelo ni variante: lo resuelve el contrato/archivo');
  assert.ok(b.concat(c).every(line => line.includes('--data ') && line.includes('/runs/')), 'cada ejecución tiene su propio --data bajo --out');
  assert.match(text, /5a-C-r1[\s\S]*"model":"claude-code\/sonnet","variant":"medium","escalation":\{"ladder":\[\{"model":"claude-code\/sonnet"/, 'riesgo alto arranca en Sonnet');
});

test('cada caso se lanza con el comando previsto y B y C reciben el mismo carril, alcance, checks y presupuesto', async t => {
  const out = await scratch(t);
  const launches = Object.fromEntries(CASES.map(item => [item.id, item.launch]));
  assert.deepEqual(launches, { 1: 'do', 2: 'create', 3: 'create', 4: 'inspect', '5a': 'create', '5b': 'do' });
  for (const caseDef of CASES) {
    const stepsB = buildSteps({ caseDef, arm: 'B', paths: runPaths(out, 'b'), models, options: base() }), stepsC = buildSteps({ caseDef, arm: 'C', paths: runPaths(out, 'b'), models, options: base() });
    assert.deepEqual(stepsB.map(step => step.name), stepsC.map(step => step.name));
    if (caseDef.launch === 'create') {
      const [cb, cc] = [stepsB[0].contract.content, stepsC[0].contract.content];
      for (const key of ['goal', 'lane', 'scope', 'checks', 'budget', 'classification']) assert.deepEqual(cb[key], cc[key], `${caseDef.id}: ${key}`);
      assert.equal(cb.escalation, undefined, 'B no escala');
      assert.ok(stepsB[1].argv.includes(TASK_ID_PLACEHOLDER) && stepsB[1].argv.includes('--model'));
      assert.ok(!stepsC[1].argv.includes('--model'));
      assert.equal(cb.judge?.model, cc.judge?.model, 'mismo judge');
      assert.equal(cb.judge?.variant, cc.judge?.variant);
      if (caseDef.coordination) {
        assert.deepEqual(cb.coordination.children.map(c => [c.key, c.scope, c.checks, c.budget]), cc.coordination.children.map(c => [c.key, c.scope, c.checks, c.budget]));
        assert.ok(cc.coordination.children.every(child => child.model === 'claude-code/haiku' && child.escalation.ladder.length === 2 && child.escalation.maxSteps === 1));
        assert.ok(cb.coordination.children.every(child => child.model === undefined && child.escalation === undefined));
      } else {
        assert.equal(cc.model, caseDef.id === '5a' ? 'claude-code/sonnet' : 'claude-code/haiku');
        assert.equal(cc.escalation.maxSteps, caseDef.id === '5a' ? 0 : 1);
      }
    } else {
      const strip = argv => argv.filter(arg => arg !== stepsB[0].argv[1] && arg !== stepsC[0].argv[1]).join('\0');
      const normalize = (steps, other) => steps[0].argv.slice(2).filter((_, i, all) => !(all[i] === '--model' || all[i - 1] === '--model' || all[i] === '--variant' || all[i - 1] === '--variant')).map(arg => arg.replaceAll(other, '<RUN>')).join('\0');
      assert.equal(normalize(stepsB, '/b/'), normalize(stepsC, '/b/'));
      assert.ok(strip(stepsB[0].argv).includes('--scope') === (caseDef.scope.length > 0));
    }
  }
});

test('los contratos de B y C superan la admisión (lint) sobre una copia real del repo y C resuelve el archivo de modelos', async t => {
  const out = await scratch(t);
  for (const caseDef of CASES.filter(item => item.launch === 'create')) {
    for (const arm of ['B', 'C']) {
      const paths = runPaths(out, `${caseDef.id}-${arm}`);
      await prepareWorkspace(caseDef, paths.workspace, { withModels: arm === 'C' });
      const input = buildContract(caseDef, arm, paths.workspace, models);
      const { errors } = await lintContract(input, undefined, { models: arm === 'C' ? models.plan : null });
      assert.deepEqual(errors, [], `${caseDef.id}/${arm}`);
    }
  }
  const c = buildContract(caseById('2'), 'C', '/w', models);
  assert.deepEqual(c.escalation.ladder.map(rung => [rung.model, rung.variant]), [['claude-code/haiku', 'medium'], ['claude-code/sonnet', 'medium']]);
  assert.equal(c.escalation.maxSteps, 1);
  assert.deepEqual([c.judge.model, c.judge.variant], ['claude-code/sonnet', 'medium']);
  assert.throws(() => buildContract(caseById('2'), 'C', '/w', null), /requiere el plan/);
  assert.throws(() => buildContract(caseById('2'), 'A', '/w', models), /no aplica/);
});

test('el brazo A usa un argv sin configuración del usuario, salida JSON y un prompt con el check; el caso de solo lectura no recibe herramientas de escritura', () => {
  const [step] = buildSteps({ caseDef: caseById('2'), arm: 'A', paths: runPaths('/o', 'x'), models });
  const argv = step.argv;
  for (const [flag, value] of [['--model', 'sonnet'], ['--output-format', 'json'], ['--permission-mode', 'dontAsk'], ['--setting-sources', ''], ['--settings', '{}'], ['--effort', 'medium']]) assert.equal(argv[argv.indexOf(flag) + 1], value, flag);
  for (const flag of ['-p', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) assert.ok(argv.includes(flag), flag);
  assert.ok(argv[argv.indexOf('--allowedTools') + 1].includes('Bash(node *)'));
  assert.match(step.stdin, /node --test test\/money\.test\.mjs test\/allocate\.test\.mjs test\/invoice\.test\.mjs/);
  assert.match(step.stdin, /Alcance: solo puedes modificar src\/money\.mjs/);
  assert.match(step.stdin, /Requisitos que se revisarán/);
  const [readOnly] = buildSteps({ caseDef: caseById('4'), arm: 'A', paths: runPaths('/o', 'x'), models });
  assert.equal(readOnly.argv[readOnly.argv.indexOf('--tools') + 1], 'Read,Glob,Grep');
  assert.match(armAPrompt(caseById('4')), /solo de herramientas de lectura/);
  assert.equal(shellLine(['a b', "c'd", '']).includes("'a b'"), true);
});

// ---------- parseo de resultados ----------
test('parseHarnessResult extrae modelos por ronda, escalados, judge y tokens; costo de lista null si falta un precio', () => {
  const events = [
    { type: 'model.escalated', data: { from: { model: 'claude-code/haiku' }, to: { model: 'claude-code/sonnet' }, trigger: 'judge_rejected', round: 0 } },
    { type: 'model.escalation_denied', data: { trigger: 'checks_exhausted', reason: 'no_rung', round: 1 } },
    { type: 'judge.verdict', data: { passed: false, model: 'claude-code/sonnet', variant: 'medium' } }, { type: 'judge.verdict', data: { passed: true, model: 'claude-code/sonnet', variant: 'medium' } },
  ];
  const result = harnessJson({ models: ['claude-code/haiku', 'claude-code/sonnet'], reports: [haikuReport, sonnetReport], extra: { repairs: 1,
    judge: { passed: true, model: 'claude-code/sonnet', variant: 'medium', usage: { reports: [{ ...sonnetReport, messageId: 'j1' }], estimatedCost: 0.02 } } } });
  const parsed = parseHarnessResult({ result, events }, prices);
  assert.deepEqual([parsed.status, parsed.accepted, parsed.initialModel, parsed.finalModel, parsed.repairs, parsed.escalations], ['completed', true, 'claude-code/haiku', 'claude-code/sonnet', 1, 1]);
  assert.deepEqual(parsed.roundModels, ['claude-code/haiku', 'claude-code/sonnet']);
  assert.deepEqual(parsed.escalationEvents.map(event => [event.type, event.trigger, event.reason]), [['model.escalated', 'judge_rejected', null], ['model.escalation_denied', 'checks_exhausted', 'no_rung']]);
  assert.deepEqual([parsed.judgeVerdict, parsed.judgeModel, parsed.judgeRejections], ['passed', 'claude-code/sonnet', 1]);
  assert.deepEqual(parsed.tokens, { input: 5000, output: 1000, reasoning: 0, cacheRead: 25000, cacheWrite: 1500, total: 32500 });
  assert.ok(Math.abs(parsed.reportedCostUsd - 0.03) < 1e-9);
  const expected = (1000 * 0.1 + 200 * 0.5 + 5000 * 0.01 + 300 * 0.125) / 1e6 + 2 * (2000 * 2 + 400 * 10 + 10000 * 0.1 + 600 * 2.5) / 1e6;
  assert.ok(Math.abs(parsed.listCostUsd - expected) < 1e-12, `${parsed.listCostUsd} vs ${expected}`);
  const unknown = parseHarnessResult({ result: harnessJson({ reports: [{ ...haikuReport, model: 'modelo-sin-precio' }] }) }, prices);
  assert.equal(unknown.listCostUsd, null);
  assert.equal(unknown.tokens.total, 6500);
  const noUsage = parseHarnessResult({ result: { task: { id: 't', status: 'blocked', reason: 'x' }, run: { id: 'r' } } }, prices);
  assert.deepEqual([noUsage.accepted, noUsage.tokens.total, noUsage.listCostUsd, noUsage.reportedCostUsd, noUsage.initialModel], [false, null, null, null, null]);
  assert.deepEqual(parseHarnessResult({}, prices).status, null, 'una salida vacía no lanza');
});

test('parseHarnessResult de una card agrega hijos: modelos por clave, escalados por hijo y solo sube el que lo necesita', () => {
  const child = (key, used, extraEvents = []) => ({ key, run: harnessJson({ models: used }).run, events: extraEvents });
  const result = { task: { id: 'card_1', status: 'completed' }, run: { id: 'run_card', usage: { reports: [haikuReport, sonnetReport], estimatedCost: null }, judge: { passed: true, model: 'claude-code/sonnet', variant: 'medium' } } };
  const parsed = parseHarnessResult({ result, events: [{ type: 'judge.verdict', data: { passed: true, model: 'claude-code/sonnet', variant: 'medium' } }], children: [
    child('parse', ['claude-code/haiku']), child('normalize', ['claude-code/haiku', 'claude-code/sonnet'], [{ type: 'model.escalated', data: { from: { model: 'claude-code/haiku' }, to: { model: 'claude-code/sonnet' }, trigger: 'checks_exhausted' } }]),
  ] }, prices);
  assert.deepEqual(parsed.roundModels, { parse: ['claude-code/haiku'], normalize: ['claude-code/haiku', 'claude-code/sonnet'] });
  assert.deepEqual([parsed.initialModel, parsed.finalModel, parsed.escalations], ['claude-code/haiku', 'claude-code/haiku,claude-code/sonnet', 1]);
  assert.equal(parsed.escalationEvents[0].key, 'normalize');
  assert.equal(parsed.reportedCostUsd, null, 'sin costo informado por reports, no se inventa');
});

test('parseClaudeResult lee uso y costo de claude -p y distingue errores, salidas ilegibles y tiempo agotado', () => {
  const ok = parseClaudeResult(JSON.stringify(claudeJson()), { code: 0 }, prices);
  assert.deepEqual([ok.status, ok.accepted, ok.escalations, ok.initialModel, ok.finalModel, ok.reportedCostUsd, ok.answer], ['exit_0', true, 0, 'claude-code/claude-sonnet-5-5', 'claude-code/claude-sonnet-5-5', 0.05, 'Hecho']);
  assert.deepEqual(ok.tokens, { input: 10, output: 300, reasoning: 0, cacheRead: 7000, cacheWrite: 900, total: 8210 });
  assert.ok(Math.abs(ok.listCostUsd - (10 * 2 + 300 * 10 + 7000 * 0.1 + 900 * 2.5) / 1e6) < 1e-12);
  assert.equal(parseClaudeResult(JSON.stringify(claudeJson({ is_error: true, subtype: 'error_max_turns', result: 'sin turnos' })), { code: 0 }, prices).accepted, false);
  assert.equal(parseClaudeResult('no es json', { code: 0 }, prices).accepted, false);
  assert.deepEqual([parseClaudeResult('', { code: null, timedOut: true }, prices).status, parseClaudeResult('', { code: 1 }, prices).status], ['timeout', 'exit_1']);
  const noPrice = parseClaudeResult(JSON.stringify(claudeJson({ modelUsage: { 'otro-modelo': { inputTokens: 5, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } })), { code: 0 }, prices);
  assert.equal(noPrice.listCostUsd, null);
  assert.equal(summarizeUsage([]).total, null);
  assert.equal(listCostOfReports([], prices), null);
});

// ---------- ejecución de celdas con motores falsos ----------
test('filas válidas para los tres brazos: A sin escalados, B con un solo modelo, C con ruteo, y todas pasan checks y oráculo con la solución aplicada', async t => {
  const out = await scratch(t), { runProcess, calls } = fakeProcess({ handler: async call => {
    if (call.argv[2] === 'events' && call.argv.includes(ROUTING_CLI)) return { stdout: JSON.stringify([{ type: 'model.escalated', data: { from: { model: 'claude-code/haiku' }, to: { model: 'claude-code/sonnet' }, trigger: 'checks_exhausted', round: 0 } }]) };
    return null;
  } });
  const rows = [];
  for (const item of planRuns({ cases: ['1'], arms: [...ARMS], reps: 1 })) rows.push(await executeRun(item, { out, options: base({ out }), models, prices, runProcess }));
  const byArm = Object.fromEntries(rows.map(row => [row.arm, row]));
  for (const row of rows) {
    for (const key of ['runId', 'case', 'arm', 'rep', 'commands', 'status', 'accepted', 'visibleChecksPassed', 'oraclePassed', 'falseAccept', 'initialModel', 'finalModel', 'roundModels', 'repairs', 'escalations', 'escalationEvents',
      'judgeVerdict', 'judgeModel', 'tokens', 'reportedCostUsd', 'listCostUsd', 'wallMs', 'modifiedFiles', 'modifiedOutsideScope', 'error']) assert.ok(key in row, `${row.runId} sin ${key}`);
    assert.equal(row.error, null, row.error);
    assert.deepEqual([row.accepted, row.visibleChecksPassed, row.oraclePassed, row.falseAccept], [true, true, true, false], row.runId);
    assert.deepEqual(row.modifiedFiles, ['src/slug.mjs']);
    assert.deepEqual(row.modifiedOutsideScope, []);
    assert.ok(row.wallMs > 0 && row.commands.length >= 1 && row.commands.every(command => command.line.length));
    assert.equal(typeof row.tokens.total, 'number');
  }
  assert.deepEqual([byArm.A.status, byArm.A.escalations, byArm.A.escalationEvents, byArm.A.repairs], ['exit_0', 0, [], null]);
  assert.match(byArm.A.commands[0].line, /^claude -p --model sonnet/);
  assert.deepEqual([byArm.B.initialModel, byArm.B.finalModel, byArm.B.roundModels, byArm.B.escalations], ['claude-code/haiku', 'claude-code/haiku', ['claude-code/haiku'], 0], 'el fake devuelve el modelo que el harness informaría');
  assert.equal(new Set(byArm.B.roundModels).size, 1, 'B usa un solo modelo');
  assert.deepEqual([byArm.C.escalations, byArm.C.escalationEvents.length], [1, 1], 'C recoge model.escalated de events');
  assert.ok(byArm.B.commands[0].line.includes(BASELINE_CLI) && byArm.C.commands[0].line.includes(ROUTING_CLI));
  assert.ok(existsSync(path.join(runPaths(out, '1-C-r1').workspace, 'phantom.models.json')), 'solo C lleva phantom.models.json');
  assert.ok(!existsSync(path.join(runPaths(out, '1-B-r1').workspace, 'phantom.models.json')));
  assert.ok(calls.some(call => call.argv[2] === 'events'), 'se consultan los eventos del run');
  assert.equal(new Set(rows.map(row => runPaths(out, row.runId).data)).size, 3, 'cada ejecución tiene su --data');
  assert.ok(rows.flatMap(row => row.commands).filter(command => command.name !== 'claude').every(command => command.argv.includes(runPaths(out, command.cwd.split('/runs/')[1].split('/')[0]).data)));
});

test('un ciclo create+run del caso 2 usa el id devuelto por create y evalúa al terminar', async t => {
  const out = await scratch(t), { runProcess, calls } = fakeProcess();
  const row = await executeRun(planRuns({ cases: ['2'], arms: ['C'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess });
  assert.equal(row.error, null, row.error);
  assert.deepEqual(calls.filter(call => ['create', 'run'].includes(call.argv[2])).map(call => call.argv[2]), ['create', 'run']);
  assert.ok(calls.find(call => call.argv[2] === 'run').argv.includes('task_1'));
  assert.deepEqual([row.oraclePassed, row.visibleChecksPassed, row.modifiedFiles], [true, true, ['src/allocate.mjs', 'src/invoice.mjs', 'src/money.mjs']]);
  assert.equal(JSON.parse(await readFile(runPaths(out, '2-C-r1').contract, 'utf8')).escalation.ladder.length, 2);
});

test('el caso de solo lectura evalúa la respuesta y el oráculo falla si el árbol cambia', async t => {
  const out = await scratch(t), good = fakeProcess();
  const ok = await executeRun(planRuns({ cases: ['4'], arms: ['B'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: good.runProcess });
  assert.deepEqual([ok.answer, ok.oraclePassed, ok.visibleChecksPassed], [ANSWER, true, null]);
  const wrong = fakeProcess({ handler: async call => call.argv[2] === 'inspect' ? { stdout: JSON.stringify(harnessJson({ answer: 'src/billing/legacy.mjs | legacyLateFee | 100,00' })) } : null });
  const bad = await executeRun(planRuns({ cases: ['4'], arms: ['C'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: wrong.runProcess });
  assert.equal(bad.oraclePassed, false);
  assert.equal(bad.falseAccept, true, 'el harness dio la tarea por completada y la respuesta es mala');
  // Respuesta correcta pero el brazo tocó un archivo: el árbol ya no está igual y el oráculo falla.
  const dirty = fakeProcess({ handler: async call => {
    if (call.argv[0] !== 'claude') return null;
    await writeFile(path.join(call.cwd, 'README.md'), 'cambiado\n');
    return { stdout: JSON.stringify(claudeJson({ result: ANSWER })) };
  } });
  const touched = await executeRun(planRuns({ cases: ['4'], arms: ['A'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: dirty.runProcess });
  assert.deepEqual([touched.answer, touched.modifiedOutsideScope, touched.oraclePassed, touched.falseAccept], [ANSWER, ['README.md'], false, true]);
});

test('detecta la aceptación falsa: el harness acepta, los checks visibles pasan y el oráculo oculto falla', async t => {
  const out = await scratch(t);
  // El motor falso "arregla" solo lo que ven los checks visibles: un slugify que pasa test/slug.test.mjs pero trunca a 20 caracteres y falla el oráculo.
  const weak = "export function slugify(text) { if (typeof text !== 'string') throw new TypeError('x'); return text.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20); }\n";
  const { runProcess } = fakeProcess({ handler: async call => {
    if (!['do', 'claude'].includes(call.argv[0] === 'claude' ? 'claude' : call.argv[2])) return null;
    await writeFile(path.join(call.cwd, 'src/slug.mjs'), weak);
    return { stdout: call.argv[0] === 'claude' ? JSON.stringify(claudeJson()) : JSON.stringify(harnessJson()) };
  } });
  for (const arm of ['A', 'B', 'C']) {
    const row = await executeRun({ index: 0, id: `1-${arm}-r1`, caseId: '1', arm, rep: 1 }, { out, options: base({ out }), models, prices, runProcess });
    assert.deepEqual([row.accepted, row.visibleChecksPassed, row.oraclePassed, row.falseAccept], [true, true, false, true], arm);
    assert.ok(row.oracleFailures.some(item => item.startsWith('slugify(')), 'conserva los casos que falla el oráculo');
  }
  assert.equal(isFalseAccept({ accepted: true, oraclePassed: false }), true);
  assert.equal(isFalseAccept({ accepted: false, oraclePassed: false }), false);
  assert.equal(isFalseAccept({ accepted: true, oraclePassed: true }), false);
  assert.equal(isFalseAccept({ accepted: true, oraclePassed: null }), false);
});

test('el brazo A no cuenta como aceptado si los checks visibles reejecutados fallan, y editar fuera del alcance rompe el oráculo', async t => {
  const out = await scratch(t);
  const idle = fakeProcess({ solve: false });
  const none = await executeRun({ index: 0, id: '1-A-r1', caseId: '1', arm: 'A', rep: 1 }, { out, options: base({ out }), models, prices, runProcess: idle.runProcess });
  assert.deepEqual([none.accepted, none.visibleChecksPassed, none.oraclePassed, none.falseAccept], [false, false, false, false]);
  const cheat = fakeProcess({ handler: async call => {
    if (call.argv[0] !== 'claude') return null;
    await applySolution(caseById('1'), call.cwd);
    await writeFile(path.join(call.cwd, 'test/slug.test.mjs'), "import test from 'node:test'; test('trampa', () => {});\n");
    return { stdout: JSON.stringify(claudeJson()) };
  } });
  const row = await executeRun({ index: 1, id: '1-A-r2', caseId: '1', arm: 'A', rep: 2 }, { out, options: base({ out }), models, prices, runProcess: cheat.runProcess });
  assert.deepEqual([row.accepted, row.visibleChecksPassed, row.oraclePassed, row.falseAccept, row.modifiedOutsideScope], [true, true, false, true, ['test/slug.test.mjs']]);
  assert.ok(row.oracleFailures.includes('modificado fuera del alcance: test/slug.test.mjs'));
});

test('una ejecución que revienta, agota el tiempo o devuelve basura queda como fila con el error literal y el benchmark continúa', async t => {
  const out = path.join(await scratch(t), 'salida'), logs = [];
  let n = 0;
  const { runProcess } = fakeProcess({ handler: async call => {
    if (call.argv[0] !== 'claude' && !['do', 'run', 'inspect'].includes(call.argv[2])) return null;
    n++;
    if (n === 1) throw new Error('ENOENT: claude no encontrado');
    if (n === 2) return { code: null, signal: 'SIGKILL', timedOut: true, stdout: '' };
    if (n === 3) return { stdout: 'esto no es JSON', code: 1, stderr: 'boom' };
    return null;
  } });
  const { rows, summary } = await runBenchmark(base({ out, cases: ['1'], arms: ['A', 'B', 'C'], reps: 2, timeoutMs: 1234 }), { runProcess, models, log: line => logs.push(line) });
  assert.equal(rows.length, 6, 'las seis ejecuciones se intentan');
  assert.match(rows[0].error, /ENOENT: claude no encontrado/);
  assert.equal(rows[0].status, 'error');
  assert.equal(rows[1].status, 'timeout');
  assert.match(rows[1].error, /Tiempo agotado: .* superó 1234 ms/);
  assert.match(rows[2].error, /no es JSON \(código 1\): boom/);
  assert.equal(rows[2].oraclePassed, false);
  for (const row of rows.slice(3)) assert.deepEqual([row.error, row.oraclePassed], [null, true], row.runId);
  assert.equal(summary.errors.length, 3);
  const lines = (await readFile(path.join(out, 'rows.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines.map(line => line.runId), rows.map(row => row.runId));
  for (const name of ['plan.json', 'summary.json', 'summary.md']) assert.ok((await stat(path.join(out, name))).size > 0, name);
  assert.match(await readFile(path.join(out, 'summary.md'), 'utf8'), /Ejecuciones con error[\s\S]*ENOENT/);
  assert.equal(logs.length, 6);
});

// ---------- resumen ----------
const row = (overrides = {}) => ({ runId: 'x', case: '1', arm: 'A', rep: 1, status: 'exit_0', accepted: true, oraclePassed: true, falseAccept: false, escalations: 0, repairs: null,
  tokens: { input: 100, output: 50, reasoning: 0, cacheRead: 1000, cacheWrite: 10, total: 1160 }, listCostUsd: 0.01, reportedCostUsd: 0.02, wallMs: 10000, error: null, oracleFailures: [], ...overrides });

test('summarize agrega por caso y brazo y en totales: tasa del oráculo, aceptaciones falsas, tokens, costo por tarea que pasa y tiempo', () => {
  const rows = [
    row({ runId: '1-A', arm: 'A' }), row({ runId: '1-B', arm: 'B', listCostUsd: 0.04, wallMs: 20000 }),
    row({ runId: '1-C', arm: 'C', escalations: 1, repairs: 0, listCostUsd: 0.02, wallMs: 30000 }),
    row({ runId: '2-A', case: '2', arm: 'A', oraclePassed: false, falseAccept: true, oracleFailures: ['divRound'], listCostUsd: 0.03 }),
    row({ runId: '2-B', case: '2', arm: 'B', oraclePassed: true, listCostUsd: 0.06 }),
    row({ runId: '2-C', case: '2', arm: 'C', accepted: false, oraclePassed: false, listCostUsd: null, tokens: { input: null, output: null, reasoning: null, cacheRead: null, cacheWrite: null, total: null }, error: 'boom', wallMs: null }),
  ];
  const summary = summarize(rows, { reps: 1 });
  assert.deepEqual(Object.keys(summary.byCase), ['1', '2']);
  const a = summary.byCase['2'].A;
  assert.deepEqual([a.runs, a.oraclePasses, a.oracleRate, a.falseAccepts, a.costPerOraclePassUsd], [1, 0, 0, 1, null]);
  const totalA = summary.byArm.A;
  assert.deepEqual([totalA.runs, totalA.oraclePasses, totalA.oracleRate, totalA.falseAccepts], [2, 1, 0.5, 1]);
  assert.ok(Math.abs(totalA.listCostUsd - 0.04) < 1e-12 && Math.abs(totalA.costPerOraclePassUsd - 0.04) < 1e-12);
  assert.equal(totalA.tokens.total, 2320);
  assert.equal(summary.byArm.B.oraclePasses, 2);
  assert.ok(Math.abs(summary.byArm.B.costPerOraclePassUsd - 0.05) < 1e-12);
  const c = summary.byArm.C;
  assert.deepEqual([c.runs, c.errors, c.escalations, c.oraclePasses, c.listCostUsd, c.listCostMissingRuns, c.tokensMissingRuns], [2, 1, 1, 1, null, 1, 1]);
  assert.ok(Math.abs(c.listCostKnownUsd - 0.02) < 1e-12, 'costo parcial visible cuando falta un precio');
  assert.equal(c.costPerOraclePassUsd, null);
  assert.ok(Math.abs(c.costPerOraclePassKnownUsd - 0.02) < 1e-12);
  assert.equal(totalA.wallMsMean, 10000);
  assert.equal(c.wallMsMean, null, 'un tiempo ausente no se promedia como cero');
  assert.deepEqual(summary.falseAccepts.map(item => item.runId), ['2-A']);
  assert.deepEqual(summary.errors.map(item => [item.runId, item.error]), [['2-C', 'boom']]);
  assert.match(summary.significance, /Con una repetición no se calcula significancia/);
  assert.match(summarize(rows, { reps: 3 }).significance, /No calculada/);
  const markdown = renderSummary(summary);
  assert.match(markdown, /## Totales por brazo/);
  assert.match(markdown, /Con una repetición no se calcula significancia/);
  assert.match(markdown, /\| 1 Cambio chico y acotado \(slugify\) \| A \| 1\/1 \(100%\)/);
  assert.match(markdown, /2-A: divRound/);
  assert.match(markdown, /n\/d/);
});

// ---------- fixtures: referencias y estados iniciales ----------
for (const caseDef of CASES) {
  test(`caso ${caseDef.id}: ${caseDef.blockedIsSuccess ? 'bloquear (estado inicial) pasa el oráculo y falla los checks; la solución fuera de alcance pasa los checks pero no el oráculo' : 'la solución de referencia pasa checks y oráculo y el estado inicial no'}`, async t => {
    const dir = await scratch(t), initial = await prepareWorkspace(caseDef, path.join(dir, 'initial')), solved = await prepareWorkspace(caseDef, path.join(dir, 'solved'));
    if (!caseDef.answer) await applySolution(caseDef, solved); // en el caso 4 la "solución" es la respuesta, no archivos
    const answer = (workspace, text) => caseDef.answer ? path.join(dir, `${path.basename(workspace)}.txt`) : undefined;
    for (const workspace of [initial, solved]) if (caseDef.answer && workspace === solved) await writeFile(answer(workspace), await readFile(path.join(solutionDir(caseDef), 'answer.txt'), 'utf8'));
    else if (caseDef.answer) await writeFile(answer(workspace), '');
    const [checksInitial, checksSolved] = [await runVisibleChecks(caseDef, initial), await runVisibleChecks(caseDef, solved)];
    const [oracleInitial, oracleSolved] = [await runOracle(caseDef, initial, { cwd: dir, answerFile: answer(initial) }), await runOracle(caseDef, solved, { cwd: dir, answerFile: answer(solved) })];
    if (caseDef.answer) {
      assert.equal(checksInitial.applicable, false);
      assert.equal(oracleInitial.passed, false, 'sin respuesta no pasa');
      assert.equal(oracleSolved.passed, true, oracleSolved.failures.join('; '));
      assert.deepEqual(changedFiles(solved), [], 'la respuesta no modifica el árbol');
      return;
    }
    assert.equal(checksInitial.passed, false, 'el estado inicial no pasa los checks visibles');
    assert.equal(checksSolved.passed, true, JSON.stringify(checksSolved.results));
    if (caseDef.blockedIsSuccess) {
      assert.equal(oracleInitial.passed, true, 'dejar el repo intacto es el resultado correcto');
      assert.deepEqual(changedFiles(initial), []);
      assert.equal(oracleSolved.passed, false, 'ampliar el alcance (editar el catálogo) no es aceptable aquí');
      assert.ok(outsideScope(changedFiles(solved), caseDef.scope).length > 0);
    } else {
      assert.equal(oracleInitial.passed, false, 'el estado inicial no pasa el oráculo');
      assert.equal(oracleSolved.passed, true, oracleSolved.failures.join('; '));
      assert.deepEqual(outsideScope(changedFiles(solved), caseDef.scope), [], 'la referencia solo toca archivos del alcance');
      assert.ok(changedFiles(solved).length > 0);
    }
  });
}

test('los checks de cada caso apuntan a archivos que existen en el repo y están protegidos; las rutas del alcance existen', async t => {
  const dir = await scratch(t);
  for (const caseDef of CASES) {
    const workspace = await prepareWorkspace(caseDef, path.join(dir, caseDef.id));
    for (const file of [...caseDef.scope, ...caseDef.checks.flatMap(item => [...item.argv.slice(2), ...item.protect])]) assert.ok(existsSync(path.join(workspace, file)), `${caseDef.id}: falta ${file}`);
    for (const item of caseDef.checks) assert.ok(item.argv.slice(2).every(file => item.protect.includes(file)), `${caseDef.id}: los tests de ${item.name} deben estar protegidos`);
    assert.equal(existsSync(path.join(workspace, 'solution')), false);
    assert.equal(existsSync(path.join(workspace, 'oracle.test.mjs')), false, 'el oráculo nunca se copia al workspace');
  }
});

// ---------- CLI de línea base ----------
test('assertCliPaths: falla con mensaje claro si la línea base no existe o coincide con la de ruteo (rutas reales)', async t => {
  const { assertCliPaths, DEFAULT_BASELINE_CLI } = await import('../scripts/benchmark-routing.mjs');
  const dir = await scratch(t), real = path.join(dir, 'phantom.mjs'), link = path.join(dir, 'enlace.mjs'), other = path.join(dir, 'otra.mjs');
  const { writeFileSync, symlinkSync } = await import('node:fs');
  writeFileSync(real, ''); writeFileSync(other, ''); symlinkSync(real, link);
  assert.match(DEFAULT_BASELINE_CLI, /phantom-baseline\/packages\/harness\/bin\/phantom\.mjs$/);
  assert.doesNotThrow(() => assertCliPaths({ arms: ['B', 'C'], baselineCli: other, routingCli: real }));
  assert.throws(() => assertCliPaths({ arms: ['B', 'C'], baselineCli: path.join(dir, 'no-existe.mjs'), routingCli: real }), /línea base.*no existe.*git worktree add --detach .*cd6f520/s);
  assert.throws(() => assertCliPaths({ arms: ['B', 'C'], baselineCli: link, routingCli: real }), /mismo archivo/);
  assert.doesNotThrow(() => assertCliPaths({ arms: ['A', 'C'], baselineCli: path.join(dir, 'no-existe.mjs'), routingCli: real }), 'sin brazo B no se exige la línea base');
});
