import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModelPlan, parseModelPlan, resolveRole, judgeFor } from '../src/model-routing.mjs';

const example = fileURLToPath(new URL('../examples/phantom.models.example.json', import.meta.url));

const base = () => ({
  version: 1,
  models: {
    haiku: { id: 'claude-code/haiku', tier: 1, price: { inputPerMTok: 1, outputPerMTok: 5 } },
    sonnet: { id: 'claude-code/sonnet', tier: 2, price: {} },
    opus: { id: 'claude-code/opus', tier: 3 },
    gpt: { id: 'openai/gpt-x', tier: 2 }
  },
  prices: { 'anthropic/x': { inputPerMTok: 1, outputPerMTok: 2 } },
  planner: { model: 'haiku', variant: 'low' },
  lanes: {
    direct: {
      executor: {
        ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }, { model: 'opus', variant: 'high' }],
        start: { complexity: { simple: 0, complex: 1 }, risk: { high: 2 } }
      },
      judge: { model: 'sonnet', variant: 'medium' }
    },
    coordinated: { children: { ladder: [{ model: 'haiku' }, { model: 'sonnet' }] } }
  },
  escalation: { maxSteps: 1, on: ['judge_rejected'], roundsPerStep: 2, carry: 'reset' }
});
const plan = () => parseModelPlan(base());
const mutate = fn => { const doc = base(); fn(doc); return doc; };
const rejects = (fn, key) => assert.throws(() => parseModelPlan(mutate(fn)), error => error.message.startsWith('models_invalid') && error.message.includes(key), key);

async function tmp(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-models-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('sin archivo devuelve null y con archivo válido lo carga', async t => {
  const root = await tmp(t);
  assert.equal(await loadModelPlan(root), null);
  await writeFile(path.join(root, 'phantom.models.json'), JSON.stringify(base()));
  const loaded = await loadModelPlan(root);
  assert.equal(loaded.models.haiku.id, 'claude-code/haiku');
  assert.equal(loaded.escalation.roundsPerStep, 2);
  await writeFile(path.join(root, 'otro.json'), JSON.stringify({ version: 1, models: { a: { id: 'claude-code/haiku', tier: 1 } } }));
  assert.equal((await loadModelPlan(root, { path: path.join(root, 'otro.json') })).escalation.maxSteps, 0);
});

test('archivo inválido lanza (JSON roto y esquema)', async t => {
  const root = await tmp(t);
  await writeFile(path.join(root, 'phantom.models.json'), '{');
  await assert.rejects(loadModelPlan(root), /models_invalid/);
  await writeFile(path.join(root, 'phantom.models.json'), JSON.stringify({ version: 2, models: {} }));
  await assert.rejects(loadModelPlan(root), /version/);
});

test('validación: claves desconocidas, versión y tier', () => {
  rejects(d => { d.extra = 1; }, 'extra');
  rejects(d => { d.models.haiku.extra = 1; }, 'models.haiku.extra');
  rejects(d => { d.lanes.direct.executor.extra = 1; }, 'lanes.direct.executor.extra');
  rejects(d => { d.lanes.direct.executor.ladder[0].extra = 1; }, 'ladder[0].extra');
  rejects(d => { d.lanes.nope = {}; }, 'lanes.nope');
  rejects(d => { d.lanes.direct.children = { ladder: [{ model: 'haiku' }] }; }, 'lanes.direct.children');
  rejects(d => { d.escalation.extra = 1; }, 'escalation.extra');
  rejects(d => { d.version = 2; }, 'version');
  rejects(d => { d.models.haiku.tier = 0; }, 'models.haiku.tier');
  rejects(d => { d.models.haiku.tier = 1.5; }, 'models.haiku.tier');
  rejects(d => { d.models.haiku.id = 'haiku'; }, 'models.haiku.id');
});

test('validación: referencias, variante y escaleras', () => {
  rejects(d => { d.planner.model = 'nada'; }, 'planner.model');
  rejects(d => { d.lanes.direct.judge.model = 'nada'; }, 'lanes.direct.judge.model');
  rejects(d => { d.lanes.direct.executor.ladder[1].model = 'nada'; }, 'ladder[1].model');
  rejects(d => { d.planner.variant = 'ultra'; }, 'planner.variant');
  rejects(d => { d.lanes.direct.executor.ladder = []; }, 'ladder');
  rejects(d => { d.lanes.direct.executor.ladder[1] = { model: 'gpt' }; }, 'otro cliente');
  rejects(d => { d.lanes.direct.executor.ladder = [{ model: 'sonnet' }, { model: 'haiku' }]; }, 'decrece');
  rejects(d => { d.lanes.direct.executor.start.complexity.complex = 3; }, 'start.complexity.complex');
  rejects(d => { d.lanes.direct.executor.start.risk.high = -1; }, 'start.risk.high');
  rejects(d => { d.lanes.direct.executor.start.risk.extreme = 0; }, 'start.risk.extreme');
});

test('validación: escalación y precios', () => {
  rejects(d => { d.escalation.maxSteps = 3; }, 'escalation.maxSteps');
  rejects(d => { d.escalation.roundsPerStep = 0; }, 'escalation.roundsPerStep');
  rejects(d => { d.escalation.on = ['otro']; }, 'escalation.on');
  rejects(d => { d.escalation.carry = 'x'; }, 'escalation.carry');
  rejects(d => { d.models.haiku.price.inputPerMTok = -1; }, 'price.inputPerMTok');
  rejects(d => { d.models.haiku.price.outputPerMTok = Infinity; }, 'price.outputPerMTok');
  rejects(d => { d.models.haiku.price.cacheReadPerMTok = '0'; }, 'price.cacheReadPerMTok');
  rejects(d => { d.models.haiku.price.otra = 1; }, 'price.otra');
  rejects(d => { d.prices['anthropic/x'] = { inputPerMTok: 1 }; }, 'outputPerMTok');
});

test('validación con política: engineDenial sobre los ids usados', () => {
  assert.ok(parseModelPlan(base(), { policy: { judgeRequired: [] } }));
  assert.ok(parseModelPlan(base(), { policy: { judgeRequired: [], engines: ['claude-code', 'openai'] } }));
  assert.throws(() => parseModelPlan(mutate(d => { d.lanes.direct.executor.ladder = [{ model: 'haiku' }]; delete d.lanes.direct.executor.start; d.lanes.direct.judge = { model: 'gpt' }; }), { policy: { judgeRequired: [], engines: ['claude-code'] } }), /engine_not_enabled/);
  // Un modelo declarado pero sin usar no se rechaza.
  assert.ok(parseModelPlan(base(), { policy: { judgeRequired: [], engines: ['claude-code'] } }));
});

test('precedencia: sin plan o sin entrada es default con model null', () => {
  assert.deepEqual(resolveRole({ plan: null, lane: 'direct', role: 'executor' }), { model: null, variant: null, tier: null, ladder: [], rung: 0, source: 'default' });
  assert.equal(resolveRole({ plan: plan(), lane: 'inspect', role: 'executor' }).source, 'default');
  assert.equal(resolveRole({ plan: plan(), lane: 'live', role: 'judge' }).model, null);
});

test('precedencia: archivo, y CLI gana y desactiva la escalera', () => {
  const p = plan();
  const file = resolveRole({ plan: p, lane: 'direct', role: 'executor' });
  assert.equal(file.source, 'models-file');
  assert.equal(file.model, 'claude-code/haiku');
  assert.equal(file.ladder.length, 3);
  const cli = resolveRole({ plan: p, lane: 'direct', role: 'executor', complexity: 'complex', cli: { model: 'claude-code/opus', variant: 'max' } });
  assert.deepEqual(cli, { model: 'claude-code/opus', variant: 'max', tier: 3, ladder: [{ model: 'claude-code/opus', variant: 'max', tier: 3 }], rung: 0, source: 'cli' });
  const foreign = resolveRole({ plan: p, lane: 'direct', role: 'executor', cli: { model: 'x/y' } });
  assert.equal(foreign.tier, null);
  assert.equal(foreign.ladder.length, 1);
  const onlyVariant = resolveRole({ plan: p, lane: 'direct', role: 'executor', complexity: 'complex', cli: { variant: 'xhigh' } });
  assert.equal(onlyVariant.model, 'claude-code/sonnet');
  assert.equal(onlyVariant.variant, 'xhigh');
  assert.equal(onlyVariant.ladder.length, 1);
  assert.equal(onlyVariant.source, 'cli');
  assert.equal(resolveRole({ plan: p, lane: 'direct', role: 'judge', cli: { judgeModel: 'claude-code/haiku' } }).source, 'cli');
  assert.equal(resolveRole({ plan: p, lane: 'direct', role: 'judge' }).model, 'claude-code/sonnet');
  assert.equal(resolveRole({ plan: p, role: 'planner', cli: { plannerModel: 'claude-code/opus' } }).model, 'claude-code/opus');
  assert.deepEqual(resolveRole({ plan: p, role: 'planner' }), { model: 'claude-code/haiku', variant: 'low', tier: 1, ladder: [{ model: 'claude-code/haiku', variant: 'low', tier: 1 }], rung: 0, source: 'models-file' });
  assert.equal(resolveRole({ plan: p, lane: 'coordinated', role: 'children', cli: { model: 'claude-code/opus' } }).ladder.length, 1);
  assert.throws(() => resolveRole({ plan: p, lane: 'direct', role: 'otro' }), /role/);
});

test('peldaño inicial: complejidad, riesgo y máximo de ambos', () => {
  const p = plan();
  const at = (complexity, risk) => resolveRole({ plan: p, lane: 'direct', role: 'executor', complexity, risk });
  assert.equal(at().rung, 0);
  assert.equal(at('simple').rung, 0);
  assert.equal(at('complex').rung, 1);
  assert.equal(at('complex').model, 'claude-code/sonnet');
  assert.deepEqual(at('complex').ladder.map(r => r.model), ['claude-code/sonnet', 'claude-code/opus']);
  assert.equal(at('simple', 'high').rung, 2);
  assert.equal(at('complex', 'high').rung, 2);
  assert.equal(at('complex', 'low').rung, 1, 'el riesgo no baja el punto de partida');
  assert.equal(at('simple', 'medium').rung, 0);
});

test('judgeFor: tier menor, mismo modelo con variante menor y tier desconocido', () => {
  const p = plan();
  // Tier menor: sube al modelo del ejecutor conservando la variante configurada.
  assert.deepEqual(judgeFor({ plan: p, configured: { model: 'claude-code/haiku', variant: 'high' }, executor: { model: 'claude-code/opus', variant: 'medium' } }),
    { model: 'claude-code/opus', variant: 'high', tier: 3, adjusted: true, warning: null });
  // Mismo modelo con variante menor: sube a la del ejecutor.
  assert.deepEqual(judgeFor({ plan: p, configured: { model: 'claude-code/sonnet', variant: 'low' }, executor: { model: 'claude-code/sonnet', variant: 'high' } }),
    { model: 'claude-code/sonnet', variant: 'high', tier: 2, adjusted: true, warning: null });
  // Variante igual o mayor, o tier mayor: sin cambios.
  assert.equal(judgeFor({ plan: p, configured: { model: 'claude-code/sonnet', variant: 'max' }, executor: { model: 'claude-code/sonnet', variant: 'high' } }).adjusted, false);
  assert.equal(judgeFor({ plan: p, configured: { model: 'claude-code/opus', variant: 'low' }, executor: { model: 'claude-code/haiku', variant: 'max' } }).adjusted, false);
  // Tier desconocido: configurado sin cambios con aviso.
  assert.deepEqual(judgeFor({ plan: p, configured: { model: 'claude-code/sonnet', variant: 'low' }, executor: { model: 'x/y', variant: 'high' } }),
    { model: 'claude-code/sonnet', variant: 'low', tier: 2, adjusted: false, warning: 'tier_unknown' });
  assert.equal(judgeFor({ plan: null, configured: { model: 'claude-code/sonnet' }, executor: { model: 'claude-code/opus' } }).warning, 'tier_unknown');
});

test('el ejemplo de examples/ valida y resuelve', async () => {
  const p = await loadModelPlan('/inexistente', { path: example });
  assert.equal(p.models.opus.tier, 3);
  assert.equal(resolveRole({ plan: p, lane: 'direct', role: 'executor', complexity: 'complex' }).model, 'claude-code/sonnet');
  assert.ok(await loadModelPlan('/inexistente', { path: example, policy: { judgeRequired: [], engines: ['claude-code'] } }));
});
