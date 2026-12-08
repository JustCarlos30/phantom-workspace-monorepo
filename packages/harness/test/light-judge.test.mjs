import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, chmod, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { cliFile } from '../src/package-info.mjs';
import { fixture, fakeBinary } from './helpers.mjs';
import { route } from '../src/routing.mjs';
import { contract } from '../src/contract.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot } from '../src/workspace.mjs';
import { assignModels, parseModelPlan, LIGHT_JUDGE_BUDGET, LIGHT_JUDGE_THRESHOLD } from '../src/model-routing.mjs';
import { patchSize, lightJudgeSkip } from '../src/runtime.mjs';
import { phantomRecords } from '../src/ledger.mjs';

// Judge ligero automático de lanes.direct.judge.auto.
const CHECK = [process.execPath, 'check.mjs'];
const models = (judge = { model: 'sonnet', variant: 'low', auto: true }, extra = {}) => ({
  version: 1,
  models: { haiku: { id: 'claude-code/haiku', tier: 1 }, sonnet: { id: 'claude-code/sonnet', tier: 2 }, opus: { id: 'claude-code/opus', tier: 3 } },
  lanes: {
    direct: { executor: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }], start: { complexity: { simple: 0, complex: 1 } } }, judge },
    coordinated: { children: { ladder: [{ model: 'haiku', variant: 'medium' }] }, judge: { model: 'sonnet' } },
  },
  escalation: { maxSteps: 1, on: ['checks_exhausted', 'judge_rejected'], roundsPerStep: 1, carry: 'patch' },
  ...extra,
});
const writeModels = (root, doc = models()) => writeFile(path.join(root, 'phantom.models.json'), JSON.stringify(doc));
const direct = (extra = {}) => ({ goal: 'Corregir sum', lane: 'direct', workspace: '/tmp/x', scope: ['sum.mjs'], checks: [{ name: 'c', argv: CHECK }], ...extra });
const light = (model, variant) => ({ requirements: [], budget: { ...LIGHT_JUDGE_BUDGET }, model, variant });

// CLI con un `claude` que falla al instante: do crea y guarda el contrato sin llamar a ningún proveedor.
async function cli(f) {
  const bin = path.join(f.home, 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'claude'), '#!/bin/sh\n[ "$1" = "--version" ] && { echo \'9.9.9 (Fake Claude)\'; exit 0; }\nexit 1\n');
  await chmod(path.join(bin, 'claude'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PHANTOM_SWEEP: '0' };
  return (...args) => {
    try { return { ok: true, stdout: execFileSync(process.execPath, [cliFile, ...args, '--data', path.join(f.home, 'state')], { encoding: 'utf8', stdio: 'pipe', env }) }; }
    catch (error) { return { ok: false, stdout: error.stdout, stderr: error.stderr }; }
  };
}
const newest = f => f.store.list().at(-1);

test('archivo: auto y budget del judge se validan; auto true fuera de direct se rechaza', () => {
  const bad = (judge, lane, key) => {
    const doc = models();
    if (lane === 'direct') doc.lanes.direct.judge = judge; else doc.lanes[lane] = { ...(doc.lanes[lane] ?? {}), judge };
    assert.throws(() => parseModelPlan(doc), error => error.message.startsWith('models_invalid') && error.message.includes(key), key);
  };
  bad({ model: 'sonnet', auto: 'sí' }, 'direct', 'lanes.direct.judge.auto');
  bad({ model: 'sonnet', auto: true }, 'coordinated', 'solo se aplica en direct');
  bad({ model: 'sonnet', auto: true }, 'inspect', 'lanes.inspect.judge.auto');
  bad({ model: 'sonnet', auto: true }, 'live', 'lanes.live.judge.auto');
  bad({ model: 'sonnet', budget: { maxTurns: 51 } }, 'direct', 'budget.maxTurns');
  bad({ model: 'sonnet', budget: { timeoutMs: 0 } }, 'direct', 'budget.timeoutMs');
  bad({ model: 'sonnet', budget: { maxTools: 3 } }, 'direct', 'budget.maxTools');
  const ok = models(); ok.lanes.coordinated.judge.auto = false;
  assert.equal(parseModelPlan(ok).lanes.coordinated.judge.auto, false);
  assert.deepEqual(parseModelPlan(models({ model: 'sonnet', auto: true, budget: { maxTurns: 4 } })).lanes.direct.judge, { model: 'sonnet', auto: true, budget: { maxTurns: 4 } });
});

test('assignModels: direct sin judge recibe el ligero; ausente, false, --no-judge, git u otro carril no', () => {
  const plan = parseModelPlan(models());
  assert.deepEqual(assignModels(direct(), { plan }).judge, light('claude-code/sonnet', 'low'));
  assert.doesNotThrow(() => contract(assignModels(direct(), { plan })));
  for (const judge of [{ model: 'sonnet', variant: 'low' }, { model: 'sonnet', variant: 'low', auto: false }]) {
    assert.equal(assignModels(direct(), { plan: parseModelPlan(models(judge)) }).judge, undefined, JSON.stringify(judge));
  }
  assert.equal(assignModels(direct(), { plan, autoJudge: false }).judge, undefined);
  assert.equal(assignModels(direct({ git: { message: 'x' } }), { plan }).judge, undefined);
  assert.equal(assignModels({ goal: 'x', lane: 'inspect', workspace: '/tmp/x', scope: [], checks: [] }, { plan }).judge, undefined);
  // budget del archivo; lo que no declara sale del ligero por defecto.
  const partial = parseModelPlan(models({ model: 'sonnet', variant: 'low', auto: true, budget: { maxTurns: 3 } }));
  assert.deepEqual(assignModels(direct(), { plan: partial }).judge.budget, { ...LIGHT_JUDGE_BUDGET, maxTurns: 3 });
});

test('assignModels: un judge explícito nunca se degrada; --model fijo conserva el ligero (elevado si hace falta)', () => {
  const plan = parseModelPlan(models());
  const full = { requirements: ['Suma ambos números'], budget: { timeoutMs: 240000, maxTurns: 16 } };
  assert.deepEqual(assignModels(direct({ judge: full }), { plan }).judge, { ...full, model: 'claude-code/sonnet', variant: 'low' });
  const pinned = assignModels(direct(), { plan, cli: { model: 'claude-code/haiku' } });
  assert.deepEqual([pinned.model, pinned.escalation], ['claude-code/haiku', undefined]);
  assert.deepEqual(pinned.judge, light('claude-code/sonnet', 'low'));
  const strong = assignModels(direct(), { plan, cli: { model: 'claude-code/opus', variant: 'high' } });
  assert.deepEqual([strong.judge.model, strong.judge.variant], ['claude-code/opus', 'low'], 'judgeFor lo sube al tier del ejecutor');
});

test('CLI do: judge ligero con archivo, --no-judge, --model fijo, política judgeRequired y sin archivo', async t => {
  const f = await fixture(t), run = await cli(f);
  const args = ['do', 'Corregir sum', '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify(CHECK), '--json'];
  // Sin archivo, --no-judge no cambia nada.
  run(...args, '--model', 'claude-code/haiku');
  const before = newest(f).contract;
  run(...args, '--model', 'claude-code/haiku', '--no-judge');
  assert.equal(JSON.stringify(newest(f).contract), JSON.stringify(before));
  assert.equal(before.judge, undefined);
  await writeModels(f.root);
  run(...args);
  const auto = newest(f).contract;
  assert.deepEqual(auto.judge, { requirements: [], budget: { ...LIGHT_JUDGE_BUDGET }, model: 'claude-code/sonnet', variant: 'low' });
  assert.deepEqual([auto.model, auto.variant, auto.escalation.on], ['claude-code/haiku', 'medium', ['checks_exhausted', 'judge_rejected']]);
  assert.equal(auto.budget.maxRepairs, 0);
  run(...args, '--no-judge');
  assert.equal(newest(f).contract.judge, undefined);
  run(...args, '--model', 'claude-code/haiku');
  const pinned = newest(f).contract;
  assert.deepEqual([pinned.escalation, pinned.judge?.model], [undefined, 'claude-code/sonnet']);
  await writeModels(f.root, models({ model: 'sonnet', variant: 'low' }));
  run(...args);
  assert.equal(newest(f).contract.judge, undefined, 'sin auto, como hoy');
  // La política exige judge: no se cubre con el ligero; do sigue rechazado como hoy.
  await writeModels(f.root);
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['sum.mjs'] }));
  const count = f.store.list().length;
  assert.match(run(...args).stderr, /judge obligatorio por política/);
  assert.equal(f.store.list().length, count);
  assert.match(run('inspect', 'x', '--workspace', f.root, '--no-judge').stderr, /--no-judge solo se utiliza con do y route/);
});

// Motor de planificación falso: solo responde el plan; contrato y admisión son los de producción.
const planner = text => async (store, id) => {
  const root = store.task(id).contract.workspace, start = await snapshot(root);
  const run = store.begin(id, start, root);
  store.phase(run.id, 'verifying');
  store.evidence(run.id, { passed: true, snapshot: start.hash, checks: [] });
  return store.finish(run.id, 'completed', 'Plan', { snapshot: start.hash, summary: text });
};
const plan = extra => JSON.stringify({ lane: 'direct', rationale: 'Acotado', complexity: 'simple', scope: ['sum.mjs'], ...extra });

test('route direct: plan judge false recibe el ligero; plan judge true conserva el completo; --no-judge lo omite', async t => {
  const f = await fixture(t);
  await writeModels(f.root);
  const input = (extra = {}) => ({ request: 'Corregir sum', workspace: f.root, scope: ['sum.mjs'], checks: [CHECK], maxTokens: 100000, ...extra });
  const auto = await route(f.store, input(), { executor: planner(plan({ judge: false })) });
  assert.equal(auto.stage, 'proposed', auto.reason);
  assert.deepEqual(auto.contract.judge, { requirements: [], budget: { ...LIGHT_JUDGE_BUDGET }, model: 'claude-code/sonnet', variant: 'low' });
  const full = await route(f.store, input(), { executor: planner(plan({ judge: true, requirements: ['Suma'] })) });
  assert.deepEqual(full.contract.judge, { requirements: ['Suma'], budget: { timeoutMs: 240000, maxTurns: 16, maxTokens: 90000 }, model: 'claude-code/sonnet', variant: 'low' });
  const skipped = await route(f.store, input({ autoJudge: false }), { executor: planner(plan({ judge: false })) });
  assert.equal(skipped.contract.judge, undefined);
  const g = await fixture(t);
  const legacy = await route(g.store, { ...input(), workspace: g.root, model: 'claude-code/sonnet' }, { executor: planner(plan({ judge: false })) });
  assert.equal(legacy.contract.judge, undefined, 'sin archivo, como hoy');
});

// Recorrido completo de un do: contrato como lo crea la CLI, motor Claude Code falso y judge inyectado.
async function doRun(t, doc, verdicts, { prepare, steps } = {}) {
  const f = await fixture(t);
  await writeModels(f.root, doc);
  await prepare?.(f);
  const { budget, ...spec } = f.spec;
  const created = assignModels({ ...spec, budget: { ...budget, maxTurns: 8 } }, { plan: parseModelPlan(doc) });
  const task = f.store.create(contract(created));
  const fix = { type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: 'a - b', new_string: 'a + b' } };
  const rounds = (steps ?? [[fix], []]).map((steps, i) => ({ capture: path.join(f.home, `capture-${i}.json`), steps: [{ type: 'turn', message: { id: `m${i}`, model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } }, ...steps] }));
  const calls = [];
  const result = await execute(f.store, task.id, { knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'), binary: fakeBinary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ counter: path.join(f.home, 'counter'), rounds, result: { result: 'Listo' } }) },
    judge: async args => { calls.push(args); return { verdicts: args.items.map(({ id }) => ({ id, status: verdicts[calls.length - 1], evidence: 'sum.mjs:1' })), summary: 'x',
      usage: { reports: [{ messageId: `judge-${calls.length}`, provider: 'fixture', model: 'judge', tokens: { input: 100 * calls.length, output: 1 }, cost: 0.01 }] } }; } });
  const captures = [];
  for (const round of rounds) captures.push(await readFile(round.capture, 'utf8').then(JSON.parse, () => null));
  const events = f.store.events(task.id);
  return { f, task: f.store.task(task.id), result, calls, captures, of: type => events.filter(event => event.type === type).map(event => event.data) };
}
const argModel = capture => { const a = capture.argv; return [a[a.indexOf('--model') + 1], a[a.indexOf('--effort') + 1]]; };

test('do completo: haiku entrega, el judge ligero rechaza con maxRepairs 0 y el ejecutor escala a sonnet', async t => {
  const r = await doRun(t, models(), ['unmet', 'met']);
  assert.equal(r.task.contract.budget.maxRepairs, 0);
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.captures.map(argModel), [['haiku', 'medium'], ['sonnet', 'medium']]);
  assert.deepEqual(r.of('model.escalated').map(e => [e.trigger, e.round, e.to.model]), [['judge_rejected', 0, 'claude-code/sonnet']]);
  // El judge ligero solo evalúa el goal, con su presupuesto y la variante declarada.
  assert.deepEqual(r.calls.map(call => [call.items.map(item => item.id), call.model, call.variant, call.spec.judge.budget.maxTurns]),
    [[['goal'], 'claude-code/sonnet', 'low', 6], [['goal'], 'claude-code/sonnet', 'low', 6]]);
});

test('do completo: sin peldaño disponible el rechazo del judge ligero bloquea con judge_rejected', async t => {
  const r = await doRun(t, models(undefined, { escalation: { maxSteps: 0, on: ['checks_exhausted', 'judge_rejected'] } }), ['unmet']);
  assert.equal(r.result.status, 'blocked');
  assert.match(r.result.reason, /judge_rejected: requisitos sin acreditar: goal/);
  assert.deepEqual(r.of('model.escalation_denied').map(e => [e.trigger, e.reason]), [['judge_rejected', 'no_rung']]);
  assert.equal(r.captures[1], null, 'no hubo segunda ronda');
});

// Judge ligero proporcional: lanes.direct.judge.auto como objeto { minChangedLines, minFiles }.
const sized = auto => models({ model: 'sonnet', variant: 'low', auto });

test('archivo: auto como umbral se valida y completa con los valores por defecto', () => {
  assert.deepEqual(parseModelPlan(sized({})).lanes.direct.judge.auto, { ...LIGHT_JUDGE_THRESHOLD });
  assert.deepEqual(parseModelPlan(sized({ minChangedLines: 5 })).lanes.direct.judge.auto, { minChangedLines: 5, minFiles: LIGHT_JUDGE_THRESHOLD.minFiles });
  for (const [auto, key] of [[{ minChangedLines: 0 }, 'auto.minChangedLines'], [{ minFiles: 1.5 }, 'auto.minFiles'], [{ lines: 3 }, 'auto.lines'], [[], 'lanes.direct.judge.auto']]) {
    assert.throws(() => parseModelPlan(sized(auto)), error => error.message.startsWith('models_invalid') && error.message.includes(key), key);
  }
  const coordinated = models(); coordinated.lanes.coordinated.judge.auto = { minFiles: 2 };
  assert.throws(() => parseModelPlan(coordinated), /solo se aplica en direct/);
});

test('assignModels: auto objeto escribe judge.auto en el contrato; auto true no lo escribe (como hoy)', () => {
  const judge = assignModels(direct(), { plan: parseModelPlan(sized({ minChangedLines: 8 })) }).judge;
  assert.deepEqual(judge, { ...light('claude-code/sonnet', 'low'), auto: { minChangedLines: 8, minFiles: 3 } });
  assert.deepEqual(contract(assignModels(direct(), { plan: parseModelPlan(sized({ minChangedLines: 8 })) })).judge.auto, { minChangedLines: 8, minFiles: 3 });
  assert.equal(assignModels(direct(), { plan: parseModelPlan(models()) }).judge.auto, undefined);
  assert.equal(assignModels(direct(), { plan: parseModelPlan(sized({})), autoJudge: false }).judge, undefined, '--no-judge sigue ganando');
  assert.throws(() => contract({ ...direct(), judge: { auto: { minChangedLines: 1 } } }), /minFiles/);
  assert.throws(() => contract({ goal: 'x', lane: 'inspect', workspace: '/tmp/x', scope: [], checks: [], judge: { auto: { minChangedLines: 1, minFiles: 1 } } }), Error);
});

test('patchSize y lightJudgeSkip: cuenta líneas +/- sin cabeceras; omite solo por debajo de ambos umbrales; binario nunca', () => {
  const patch = 'diff --git before/sum.mjs after/sum.mjs\n--- before/sum.mjs\n+++ after/sum.mjs\n@@ -1 +1 @@\n-export const sum = (a, b) => a - b;\n+export const sum = (a, b) => a + b;\n';
  assert.deepEqual(patchSize(patch, ['sum.mjs']), { changedLines: 2, files: 1, binary: false });
  assert.equal(lightJudgeSkip({ minChangedLines: 3, minFiles: 2 }, { changedLines: 2, files: 1, binary: false }), true);
  assert.equal(lightJudgeSkip({ minChangedLines: 2, minFiles: 2 }, { changedLines: 2, files: 1, binary: false }), false);
  assert.equal(lightJudgeSkip({ minChangedLines: 30, minFiles: 1 }, { changedLines: 2, files: 1, binary: false }), false);
  assert.equal(lightJudgeSkip({ minChangedLines: 30, minFiles: 5 }, { changedLines: 0, files: 1, binary: true }), false);
  assert.equal(lightJudgeSkip(undefined, { changedLines: 0, files: 0, binary: false }), false);
});

test('do: parche por debajo del umbral omite el judge ligero, completa y queda registrado en evento, run y ledger', async t => {
  const r = await doRun(t, sized({ minChangedLines: 20, minFiles: 3 }), []);
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.equal(r.calls.length, 0);
  const run = r.f.store.run(r.task.latestRun);
  const expected = { reason: 'below_threshold', snapshot: run.result.snapshot, changedLines: 2, files: 1, threshold: { minChangedLines: 20, minFiles: 3 } };
  assert.deepEqual(r.of('judge.skipped'), [expected]);
  assert.deepEqual(run.judgeSkipped, expected);
  assert.equal(run.judge, undefined);
  assert.deepEqual(r.of('judge.started'), []);
  assert.equal(phantomRecords(r.f.store).find(row => row.sessionId === run.id).judge, 'skipped_size');
});

test('do: parche que alcanza el umbral ejecuta el judge ligero como hoy', async t => {
  const r = await doRun(t, sized({ minChangedLines: 2, minFiles: 3 }), ['met']);
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.equal(r.calls.length, 1);
  assert.deepEqual(r.of('judge.skipped'), []);
  const run = r.f.store.run(r.task.latestRun);
  assert.equal(phantomRecords(r.f.store).find(row => row.sessionId === run.id).judge, 'ran');
});

test('do: la política judgeRequired nunca se omite por tamaño aunque el contrato traiga el ligero proporcional', async t => {
  const r = await doRun(t, sized({ minChangedLines: 50, minFiles: 9 }), ['met'], {
    prepare: f => writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['sum.mjs'] })) });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.equal(r.calls.length, 1);
  assert.deepEqual(r.of('judge.skipped'), []);
});

test('do: auto true conserva el judge en un parche pequeño; el ledger cuenta también el veredicto que rechazó', async t => {
  const small = await doRun(t, models(), ['met']);
  assert.equal(small.calls.length, 1);
  assert.deepEqual(small.of('judge.skipped'), []);
  // Rechazo, escalado y aceptación: los dos veredictos quedan en run.judges y en el ledger.
  const r = await doRun(t, models(), ['unmet', 'met']);
  assert.equal(r.result.status, 'completed', r.result.reason);
  const run = r.f.store.run(r.task.latestRun);
  assert.deepEqual(run.judges.map(j => [j.round, j.passed, j.unmet]), [[0, false, ['goal']], [1, true, []]]);
  const record = phantomRecords(r.f.store).find(row => row.sessionId === run.id);
  const judgeTokens = record.tokens.input - run.usage.reports.reduce((sum, report) => sum + (report.tokens?.input ?? 0), 0);
  assert.equal(judgeTokens, 100 + 200);
});

test('do: tras un rechazo del judge, una reparación por debajo del umbral no omite el segundo veredicto', async t => {
  // Ronda 0: 4 líneas (alcanza el umbral 3, el judge rechaza). Ronda 1: la reparación deja 2 líneas (por debajo).
  const edit = (from, to) => ({ type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: from, new_string: to } });
  const steps = [[edit('a - b;', 'a + b;\n// 1\n// 2')], [edit('a + b;\n// 1\n// 2', 'a + b;')]];
  const r = await doRun(t, sized({ minChangedLines: 3, minFiles: 3 }), ['unmet', 'met'], { steps });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.of('judge.skipped'), []);
});
