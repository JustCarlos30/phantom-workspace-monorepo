import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, chmod, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliFile } from '../src/package-info.mjs';
import { fixture } from './helpers.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';
import { route } from '../src/routing.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { declaredModels } from '../src/policy.mjs';
import { assignModels, parseModelPlan, modelAdmission, loadModelPlan, VARIANTS } from '../src/model-routing.mjs';
import { CLAUDE_EFFORTS } from '../src/claude-code.mjs';
import { priceTable } from '../src/pricing.mjs';
import { snapshot } from '../src/workspace.mjs';

const example = fileURLToPath(new URL('../examples/phantom.models.example.json', import.meta.url));
const CHECK = [process.execPath, 'check.mjs'];

const models = (extra = {}) => ({
  version: 1,
  models: { haiku: { id: 'claude-code/haiku', tier: 1 }, sonnet: { id: 'claude-code/sonnet', tier: 2 }, opus: { id: 'claude-code/opus', tier: 3 } },
  planner: { model: 'haiku', variant: 'low' },
  lanes: {
    inspect: { executor: { ladder: [{ model: 'haiku', variant: 'medium' }] } },
    direct: {
      executor: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }, { model: 'opus', variant: 'high' }],
        start: { complexity: { simple: 0, complex: 1 }, risk: { high: 2 } } },
      judge: { model: 'sonnet', variant: 'medium' },
    },
    coordinated: { children: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }] }, judge: { model: 'sonnet', variant: 'high' } },
  },
  escalation: { maxSteps: 1, on: ['checks_exhausted', 'judge_rejected'], roundsPerStep: 1, carry: 'patch' },
  ...extra,
});
const writeModels = (root, doc = models()) => writeFile(path.join(root, 'phantom.models.json'), JSON.stringify(doc));

// Motor de planificación falso: solo responde el plan; el contrato y la admisión son los de producción.
const planner = text => async (store, id) => {
  const root = store.task(id).contract.workspace, start = await snapshot(root);
  const run = store.begin(id, start, root);
  store.phase(run.id, 'verifying');
  store.evidence(run.id, { passed: true, snapshot: start.hash, checks: [] });
  return store.finish(run.id, 'completed', 'Plan', { snapshot: start.hash, summary: text });
};
const directPlan = (extra = {}) => JSON.stringify({ lane: 'direct', rationale: 'Cambio acotado', complexity: 'simple', scope: ['sum.mjs'], ...extra });
const routeInput = (f, extra = {}) => ({ request: 'Corregir sum', workspace: f.root, model: 'claude-code/sonnet', scope: ['sum.mjs'], checks: [CHECK], maxTokens: 100000, ...extra });
const coordinatedPlan = JSON.stringify({ lane: 'coordinated', rationale: 'Separable', complexity: 'complex', scope: ['api.mjs', 'client.mjs'], children: [
  { key: 'api', goal: 'API', scope: ['api.mjs'], checks: ['check-1'], interface: 'readValue()', criteria: 'pasa' },
  { key: 'client', goal: 'Cliente', scope: ['client.mjs'], checks: ['check-2'], dependencies: ['api'], interface: 'valueOf()', criteria: 'pasa' },
], judge: true, requirements: ['El cliente lee value'] });
const coordinatedInput = (f, extra = {}) => ({ request: 'Integrar', workspace: f.root, scope: ['api.mjs', 'client.mjs'],
  checks: ['api-check.mjs', 'client-check.mjs'].map(file => [process.execPath, file]), maxTokens: 100000, ...extra });

// CLI con un `claude` que falla al instante: do/inspect/run crean y guardan el contrato sin llamar a ningún proveedor.
async function cli(f) {
  const bin = path.join(f.home, 'bin');
  await mkdir(bin, { recursive: true });
  // Registra el argv de cada intento real (no el sondeo --version) y falla.
  await writeFile(path.join(bin, 'claude'), `#!/bin/sh\n[ "$1" = "--version" ] && { echo '9.9.9 (Fake Claude)'; exit 0; }\necho "$@" >> '${path.join(bin, 'argv.log')}'\nexit 1\n`);
  await chmod(path.join(bin, 'claude'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PHANTOM_SWEEP: '0' };
  const data = path.join(f.home, 'state');
  return (...args) => {
    try { return { ok: true, stdout: execFileSync(process.execPath, [cliFile, ...args, '--data', data], { encoding: 'utf8', stdio: 'pipe', env }) }; }
    catch (error) { return { ok: false, stdout: error.stdout, stderr: error.stderr }; }
  };
}
const newest = f => f.store.list().at(-1);

test('sin phantom.models.json: assignModels devuelve el mismo objeto', () => {
  const input = { goal: 'x', lane: 'direct', workspace: '/tmp', scope: ['a'], checks: [] };
  assert.equal(assignModels(input, { plan: null, cli: { model: 'claude-code/opus' } }), input);
});

test('sin archivo: route propone byte a byte el contrato anterior (direct simple y complejo con judge)', async t => {
  const f = await fixture(t);
  const simple = await route(f.store, routeInput(f), { executor: planner(directPlan()) });
  assert.equal(simple.stage, 'proposed', simple.reason);
  const budget = { timeoutMs: 900000, maxTurns: 40, maxTools: 150, maxRepairs: 1, maxTokens: 90000 };
  const before = { goal: 'Corregir sum', lane: 'direct', workspace: f.root, scope: ['sum.mjs'], checks: [{ name: 'check-1', argv: CHECK }], budget, model: 'claude-code/haiku' };
  assert.equal(JSON.stringify(simple.contract), JSON.stringify(contract(before)));
  const complex = await route(f.store, routeInput(f), { executor: planner(directPlan({ complexity: 'complex', judge: true, requirements: ['Suma'] })) });
  assert.equal(complex.stage, 'proposed', complex.reason);
  const judged = { ...before, model: 'claude-code/sonnet', judge: { requirements: ['Suma'], model: 'claude-code/sonnet', budget: { timeoutMs: 240000, maxTurns: 16, maxTokens: 90000 } } };
  assert.equal(JSON.stringify(complex.contract), JSON.stringify(contract(judged)));
  assert.equal(complex.contract.escalation, undefined);
});

test('sin archivo: do, inspect y card guardan el contrato anterior byte a byte; --model sigue obligatorio', async t => {
  const f = await fixture(t), run = await cli(f);
  assert.match(run('do', 'Corregir sum', '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify(CHECK)).stderr, /Se requiere --model para ejecutar/);
  run('do', 'Corregir sum', '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify(CHECK), '--model', 'claude-code/haiku', '--json');
  const done = newest(f);
  assert.equal(JSON.stringify(done.contract), JSON.stringify(contract({ goal: 'Corregir sum', workspace: f.root, lane: 'direct', scope: ['sum.mjs'], checks: [{ name: 'check-1', argv: CHECK, protect: [] }] })));
  run('inspect', 'Qué hace sum', '--workspace', f.root, '--model', 'claude-code/haiku', '--json');
  assert.equal(JSON.stringify(newest(f).contract), JSON.stringify(contract({ goal: 'Qué hace sum', workspace: f.root, lane: 'inspect', scope: [], checks: [] })));
  const c = await coordinationFixture(t), card = await cli(c), plan = path.join(c.home, 'plan.json');
  await writeFile(plan, JSON.stringify(c.spec.coordination));
  const out = card('card', 'Integrar', '--workspace', c.root, '--scope', 'api.mjs', '--scope', 'client.mjs', '--check', JSON.stringify(CHECK), '--protect', 'check.mjs', '--plan', plan, '--require', 'Lee value', '--json');
  assert.ok(out.ok, out.stderr);
  const expected = contract({ goal: 'Integrar', workspace: c.root, lane: 'coordinated', scope: ['api.mjs', 'client.mjs'], checks: [{ name: 'check-1', argv: CHECK, protect: ['check.mjs'] }],
    coordination: c.spec.coordination, judge: { requirements: ['Lee value'] } });
  assert.equal(JSON.stringify(c.store.task(JSON.parse(out.stdout).id).contract), JSON.stringify(expected));
});

test('route con archivo: ejecutor por carril, peldaño por complejidad, escalera y judge del archivo; --model opcional', async t => {
  const f = await fixture(t), calls = [];
  await writeModels(f.root);
  const executor = async (store, id, options) => { calls.push(options); return planner(directPlan())(store, id); };
  const simple = await route(f.store, routeInput(f, { model: undefined }), { executor });
  assert.equal(simple.stage, 'proposed', simple.reason);
  assert.deepEqual([calls[0].model, calls[0].variant], ['claude-code/haiku', 'low'], 'planificador del archivo');
  assert.equal(simple.contract.model, 'claude-code/haiku'); assert.equal(simple.contract.variant, 'medium');
  assert.deepEqual(simple.contract.escalation, { ladder: [{ model: 'claude-code/haiku', variant: 'medium', tier: 1 }, { model: 'claude-code/sonnet', variant: 'medium', tier: 2 },
    { model: 'claude-code/opus', variant: 'high', tier: 3 }], maxSteps: 1, roundsPerStep: 1, on: ['checks_exhausted', 'judge_rejected'], carry: 'patch' });
  const complex = await route(f.store, routeInput(f, { model: undefined }), { executor: planner(directPlan({ complexity: 'complex', judge: true, requirements: ['Suma'] })) });
  assert.equal(complex.stage, 'proposed', complex.reason);
  assert.equal(complex.contract.model, 'claude-code/sonnet');
  assert.deepEqual(complex.contract.escalation.ladder.map(rung => rung.model), ['claude-code/sonnet', 'claude-code/opus']);
  assert.deepEqual([complex.contract.judge.model, complex.contract.judge.variant], ['claude-code/sonnet', 'medium']);
});

test('route con archivo: --model y --variant fijan el ejecutor y desactivan la escalera; --planner-model gana al archivo', async t => {
  const f = await fixture(t), calls = [];
  await writeModels(f.root);
  const executor = async (store, id, options) => { calls.push(options); return planner(directPlan())(store, id); };
  const pinned = await route(f.store, routeInput(f, { model: 'claude-code/opus', variant: 'max', plannerModel: 'claude-code/sonnet' }), { executor });
  assert.equal(pinned.stage, 'proposed', pinned.reason);
  assert.deepEqual([calls[0].model, calls[0].variant], ['claude-code/sonnet', undefined]);
  assert.deepEqual([pinned.contract.model, pinned.contract.variant, pinned.contract.escalation], ['claude-code/opus', 'max', undefined]);
});

test('route con archivo: judge del archivo más débil que el ejecutor se eleva; --judge-model más débil se rechaza', async t => {
  const f = await fixture(t);
  const doc = models(); doc.lanes.direct.judge = { model: 'haiku', variant: 'high' };
  await writeModels(f.root, doc);
  const plan = planner(directPlan({ complexity: 'complex', judge: true, requirements: ['Suma'] }));
  const raised = await route(f.store, routeInput(f, { model: undefined }), { executor: plan });
  assert.equal(raised.stage, 'proposed', raised.reason);
  assert.deepEqual([raised.contract.judge.model, raised.contract.judge.variant], ['claude-code/sonnet', 'high']);
  const weak = await route(f.store, routeInput(f, { model: undefined, judgeModel: 'claude-code/haiku' }), { executor: plan });
  assert.equal(weak.stage, 'admission_rejected');
  assert.match(weak.reason, /judge_weaker: judge\.model claude-code\/haiku \(tier 1\) es más débil que el ejecutor claude-code\/sonnet \(tier 2\)/);
});

test('route con archivo: hijos de coordinated con su escalera, padre con el modelo del hijo; sin entrada del carril exige --model', async t => {
  const f = await coordinationFixture(t);
  await writeModels(f.root);
  const result = await route(f.store, coordinatedInput(f), { executor: planner(coordinatedPlan) });
  assert.equal(result.stage, 'proposed', result.reason);
  const spec = result.contract;
  assert.equal(spec.model, 'claude-code/haiku'); assert.equal(spec.escalation, undefined);
  for (const child of spec.coordination.children) {
    assert.deepEqual([child.model, child.variant], ['claude-code/haiku', 'medium']);
    assert.deepEqual(child.escalation.ladder.map(rung => rung.model), ['claude-code/haiku', 'claude-code/sonnet']);
    assert.equal(child.escalation.maxSteps, 1);
  }
  assert.deepEqual([spec.judge.model, spec.judge.variant], ['claude-code/sonnet', 'high']);
  const g = await coordinationFixture(t);
  const doc = models(); delete doc.lanes.coordinated;
  await writeModels(g.root, doc);
  const missing = await route(g.store, coordinatedInput(g), { executor: planner(coordinatedPlan) });
  assert.equal(missing.stage, 'admission_rejected'); assert.match(missing.reason, /Falta --model/);
  const legacy = await route(g.store, coordinatedInput(g, { model: 'claude-code/sonnet' }), { executor: planner(coordinatedPlan) });
  assert.equal(legacy.stage, 'proposed', legacy.reason);
  assert.deepEqual(legacy.contract.coordination.children.map(child => [child.model, child.escalation]), [['claude-code/sonnet', undefined], ['claude-code/sonnet', undefined]]);
});

test('assignModels: el riesgo solo sube el peldaño; lo declarado se respeta sin escalera', () => {
  const plan = parseModelPlan(models());
  const base = { goal: 'x', lane: 'direct', workspace: '/tmp', scope: ['a'], checks: [{ name: 'c', argv: CHECK }] };
  const risky = assignModels({ ...base, classification: { mode: 'defined', risk: 'high', reasons: ['r'] } }, { plan, complexity: 'simple' });
  assert.equal(risky.model, 'claude-code/opus'); assert.equal(risky.escalation.maxSteps, 0, 'sin peldaños por encima');
  const low = assignModels({ ...base, classification: { mode: 'defined', risk: 'low', reasons: ['r'] } }, { plan, complexity: 'complex' });
  assert.equal(low.model, 'claude-code/sonnet');
  const declared = assignModels({ ...base, model: 'claude-code/haiku' }, { plan });
  assert.deepEqual([declared.model, declared.variant, declared.escalation], ['claude-code/haiku', undefined, undefined]);
  const variantOnly = assignModels({ ...base, variant: 'max' }, { plan });
  assert.deepEqual([variantOnly.model, variantOnly.variant, variantOnly.escalation], ['claude-code/haiku', 'max', undefined]);
  assert.doesNotThrow(() => contract(risky));
});

test('CLI con archivo: do, inspect y card escriben modelos y escalera; --model es opcional; --model desactiva la escalera', async t => {
  const f = await fixture(t), run = await cli(f);
  await writeModels(f.root);
  const args = ['do', 'Corregir sum', '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify(CHECK), '--json'];
  run(...args);
  const auto = newest(f).contract;
  assert.deepEqual([auto.model, auto.variant, auto.escalation.ladder.length], ['claude-code/haiku', 'medium', 3]);
  run(...args, '--model', 'claude-code/sonnet', '--variant', 'high');
  const pinned = newest(f).contract;
  assert.deepEqual([pinned.model, pinned.variant, pinned.escalation], ['claude-code/sonnet', 'high', undefined]);
  run('inspect', 'Qué hace sum', '--workspace', f.root, '--json');
  const inspect = newest(f).contract;
  assert.deepEqual([inspect.lane, inspect.model, inspect.variant, inspect.escalation.ladder.length], ['inspect', 'claude-code/haiku', 'medium', 1]);
  const c = await coordinationFixture(t), card = await cli(c), plan = path.join(c.home, 'plan.json');
  await writeFile(plan, JSON.stringify(c.spec.coordination));
  const outside = path.join(c.home, 'otros-modelos.json');
  await writeFile(outside, JSON.stringify(models()));
  const out = card('card', 'Integrar', '--workspace', c.root, '--scope', 'api.mjs', '--scope', 'client.mjs', '--check', JSON.stringify(CHECK), '--protect', 'check.mjs',
    '--plan', plan, '--require', 'Lee value', '--models', outside, '--json');
  assert.ok(out.ok, out.stderr);
  const spec = c.store.task(JSON.parse(out.stdout).id).contract;
  assert.equal(spec.model, undefined, 'card no fija modelo del padre');
  assert.deepEqual(spec.coordination.children.map(child => [child.model, child.variant, child.escalation.ladder.length]), [['claude-code/haiku', 'medium', 2], ['claude-code/haiku', 'medium', 2]]);
  assert.deepEqual([spec.judge.model, spec.judge.variant], ['claude-code/sonnet', 'high']);
  const weak = card('card', 'Integrar', '--workspace', c.root, '--scope', 'api.mjs', '--scope', 'client.mjs', '--check', JSON.stringify(CHECK), '--protect', 'check.mjs',
    '--plan', plan, '--judge', '--judge-model', 'claude-code/haiku', '--models', outside, '--json');
  assert.equal(weak.ok, true, 'mismo tier que los hijos: se admite');
  const missing = card('card', 'Integrar', '--workspace', c.root, '--scope', 'api.mjs', '--models', path.join(c.home, 'no-existe.json'));
  assert.match(missing.stderr, /models_invalid/);
});

test('CLI run sobre un contrato sin model toma el ejecutor del archivo sin reescribir el contrato', async t => {
  const f = await fixture(t), run = await cli(f);
  const task = f.store.create(contract({ ...f.spec }));
  await writeModels(f.root);
  run('run', task.id, '--json');
  const argv = await readFile(path.join(f.home, 'bin', 'argv.log'), 'utf8');
  assert.match(argv, /--model haiku --effort medium /);
  assert.equal(f.store.task(task.id).contract.model, undefined);
  assert.equal(f.store.task(task.id).contractRevision, 1);
});

test('esquema: escalation se valida, ladder[0] coincide con model/variant y viaja a los hijos', async t => {
  const f = await coordinationFixture(t);
  const escalation = { ladder: [{ model: 'claude-code/haiku', variant: 'medium', tier: 1 }, { model: 'claude-code/sonnet', tier: 2 }], maxSteps: 1, roundsPerStep: 2, on: ['judge_rejected'], carry: 'reset' };
  const direct = { goal: 'x', lane: 'direct', workspace: f.root, scope: ['api.mjs'], checks: [{ name: 'c', argv: CHECK }], model: 'claude-code/haiku', variant: 'medium', escalation };
  assert.deepEqual(contract(direct).escalation, escalation);
  const bad = [
    [{ model: 'claude-code/sonnet' }, /ladder\[0\].*debe coincidir/],
    [{ variant: 'high' }, /ladder\[0\].*debe coincidir/],
    [{ model: undefined, variant: undefined }, /ladder\[0\].*debe coincidir/],
    [{ escalation: { ...escalation, maxSteps: 3 } }, /maxSteps/],
    [{ escalation: { ...escalation, maxSteps: 2 } }, /supera los peldaños/],
    [{ escalation: { ...escalation, roundsPerStep: 3 } }, /roundsPerStep/],
    [{ escalation: { ...escalation, on: ['otro'] } }, /escalation: on/],
    [{ escalation: { ...escalation, carry: 'x' } }, /carry/],
    [{ escalation: { ...escalation, extra: 1 } }, /campo desconocido: extra/],
    [{ escalation: { ...escalation, ladder: [escalation.ladder[0], { model: 'openai/x', tier: 2 }] } }, /otro cliente/],
    [{ escalation: { ...escalation, ladder: [escalation.ladder[0], { model: 'claude-code/sonnet', variant: 'turbo', tier: 2 }] } }, /variant/],
    [{ escalation: { ...escalation, ladder: [{ ...escalation.ladder[0], tier: 2 }, { model: 'claude-code/sonnet', tier: 1 }] } }, /decrece/],
  ];
  for (const [change, pattern] of bad) assert.throws(() => contract({ ...direct, ...change }), pattern, JSON.stringify(change));
  const children = f.spec.coordination.children.map(child => ({ ...child, model: 'claude-code/haiku', variant: 'medium', escalation }));
  const card = contract({ ...f.spec, coordination: { ...f.spec.coordination, children } });
  assert.deepEqual(card.coordination.children.map(child => child.escalation), [escalation, escalation]);
  assert.throws(() => contract({ ...f.spec, model: 'claude-code/haiku', variant: 'medium', escalation }), /se declara por hijo/);
  assert.throws(() => contract({ goal: 'x', lane: 'live', workspace: f.root, scope: ['api.mjs'], escalation }), /live no admite escalation/);
  // El hijo materializado por el padre conserva su escalera.
  const parent = f.store.create(card);
  const runId = f.store.begin(parent.id, { hash: 'x', files: {} }, f.root).id;
  const planned = f.store.plannedChild(f.store.run(runId), f.store.task(parent.id), 'api', f.root);
  assert.deepEqual(planned.escalation, escalation);
});

test('admisión: engines ve la escalera y el judge; judge.variant inválida y judge fijado más débil se rechazan', async t => {
  const f = await fixture(t);
  const escalation = { ladder: [{ model: 'openai/a', tier: 1 }, { model: 'anthropic/b', tier: 2 }], maxSteps: 1, roundsPerStep: 1, on: ['checks_exhausted'], carry: 'patch' };
  const spec = contract({ ...f.spec, model: 'openai/a', escalation, judge: { model: 'google/j', requirements: ['r'] } });
  assert.deepEqual(declaredModels(spec), ['openai/a', 'anthropic/b', 'google/j']);
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], engines: ['openai', 'google'] }));
  assert.throws(() => f.store.create(contract({ ...f.spec, model: 'openai/a', escalation })), /engine_not_enabled: create: el proveedor anthropic \(anthropic\/b\)/);
  const judged = { ...f.spec, model: 'claude-code/sonnet', judge: { requirements: ['r'], variant: 'turbo' } };
  assert.match((await lintContract(judged)).errors.join('\n'), /judge\.variant inválida para claude-code\/sonnet: turbo/);
  assert.deepEqual((await lintContract({ ...judged, judge: { requirements: ['r'], variant: 'xhigh' } })).errors, []);
  assert.deepEqual((await lintContract({ ...judged, model: 'openai/x' })).errors, [], 'fuera de Claude Code la variante es libre');
  const weak = { ...f.spec, model: 'claude-code/opus', judge: { requirements: ['r'], model: 'claude-code/sonnet' } };
  assert.deepEqual((await lintContract(weak)).errors, [], 'sin archivo el tier es desconocido: comportamiento actual');
  await writeModels(f.root);
  assert.match((await lintContract(weak)).errors.join('\n'), /judge_weaker/);
  assert.deepEqual((await lintContract({ ...weak, judge: { requirements: ['r'], model: 'claude-code/x' } })).errors, [], 'tier desconocido del judge');
  assert.deepEqual(modelAdmission(contract({ ...weak, judge: { requirements: ['r'], model: 'claude-code/opus' } }), parseModelPlan(models())), []);
});

test('precios: tramo above por tamaño de prompt y etiquetas observadas del ledger en el ejemplo', async () => {
  const plan = await loadModelPlan('/inexistente', { path: example });
  for (const id of ['claude-code/claude-haiku-5-5', 'claude-code/claude-sonnet-5-5', 'claude-code/claude-opus-5-5']) assert.ok(plan.prices[id], id);
  assert.deepEqual(plan.prices['claude-code/claude-haiku-5-5'].above, { promptTokens: 100000, inputPerMTok: 0.5, outputPerMTok: 2.5, cacheReadPerMTok: 0.05, cacheWritePerMTok: 0.625 });
  assert.deepEqual(plan.models.haiku.price.above, plan.prices['claude-code/claude-haiku-5-5'].above);
  const table = priceTable(JSON.parse(await readFile(example, 'utf8')));
  assert.equal(table.get('claude-code/claude-opus-5-5').inputPerMTok, 4);
  const doc = above => ({ version: 1, models: { h: { id: 'claude-code/haiku', tier: 1, price: { inputPerMTok: 1, outputPerMTok: 1, above } } } });
  for (const [above, key] of [[{ inputPerMTok: 1, outputPerMTok: 1 }, 'promptTokens'], [{ promptTokens: 0, inputPerMTok: 1, outputPerMTok: 1 }, 'promptTokens'],
    [{ promptTokens: 1, inputPerMTok: 1 }, 'above.outputPerMTok'], [{ promptTokens: 1, inputPerMTok: 1, outputPerMTok: 1, otra: 1 }, 'above.otra'], [{ promptTokens: 1, inputPerMTok: -1, outputPerMTok: 1 }, 'above.inputPerMTok']]) {
    assert.throws(() => parseModelPlan(doc(above)), error => error.message.includes(key), key);
  }
});

test('una sola lista de variantes: la copia pura de engine-rules coincide con la de claude-code', async () => {
  const pure = await import('../src/engine-rules.mjs');
  assert.deepEqual(VARIANTS, CLAUDE_EFFORTS);
  assert.deepEqual(pure.CLAUDE_EFFORTS, CLAUDE_EFFORTS);
});

test('phantom.models.json, engines y admisión aceptan ids de OpenRouter (proveedor/autor/modelo[:etiqueta])', async () => {
  const { parseModelPlan: pure } = await import('../src/model-plan.mjs');
  const raw = { version: 1, models: {
    cheap: { id: 'openrouter/qwen/qwen3-coder:free', tier: 1 }, strong: { id: 'openrouter/anthropic/claude-sonnet-4.5', tier: 3 },
    alias: { id: 'openrouter/~anthropic/claude-opus-latest', tier: 4 } },
  lanes: { direct: { executor: { ladder: [{ model: 'cheap', variant: 'low' }, { model: 'strong', variant: 'thinking' }] }, judge: { model: 'alias' } } } };
  const plan = parseModelPlan(raw, { policy: { engines: ['openrouter'] } });
  assert.deepEqual(plan.lanes.direct.executor.ladder.map(rung => plan.models[rung.model].id), ['openrouter/qwen/qwen3-coder:free', 'openrouter/anthropic/claude-sonnet-4.5']);
  assert.deepEqual(pure(raw), parseModelPlan(raw), 'el módulo puro valida igual sin política');
  assert.throws(() => parseModelPlan(raw, { policy: { engines: ['claude-code'] } }), /engine_not_enabled: .*openrouter/);
  assert.throws(() => parseModelPlan({ ...raw, models: { ...raw.models, bad: { id: 'anthropic/claude-3', tier: 1 } } }), /models\.bad\.id/);
  assert.throws(() => parseModelPlan({ ...raw, lanes: { direct: { executor: { ladder: [{ model: 'cheap' }, { model: 'mix' }] } } }, models: { ...raw.models, mix: { id: 'claude-code/opus', tier: 5 } } }), /otro cliente/);
  const spec = assignModels({ goal: 'x', lane: 'direct', workspace: '/w', scope: ['a.mjs'], checks: [], judge: { requirements: ['r'] } }, { plan });
  assert.equal(spec.model, 'openrouter/qwen/qwen3-coder:free');
  assert.equal(spec.escalation.ladder[1].model, 'openrouter/anthropic/claude-sonnet-4.5');
  assert.equal(spec.judge.model, 'openrouter/~anthropic/claude-opus-latest');
  assert.deepEqual(modelAdmission(spec, plan), []);
});

test('CLI: flags nuevos acotados a sus comandos y --models explícito ausente lanza', async t => {
  const f = await fixture(t), run = await cli(f);
  assert.match(run('do', 'x', '--workspace', f.root, '--planner-variant', 'low').stderr, /solo se utilizan con route/);
  assert.match(run('do', 'x', '--workspace', f.root, '--judge-variant', 'low').stderr, /se utilizan con card/);
  assert.match(run('list', '--models', 'x.json').stderr, /--models se utiliza con/);
  assert.match(run('route', 'x', '--workspace', f.root, '--judge-variant', 'turbo', '--model', 'claude-code/sonnet', '--max-tokens', '50000',
    '--scope', 'sum.mjs', '--check', JSON.stringify(CHECK)).stderr, /claude_code_variant: turbo/);
  await assert.rejects(loadModelPlan(f.root, { path: path.join(f.root, 'no-existe.json') }), /models_invalid/);
  assert.equal(await loadModelPlan(f.root), null);
});
