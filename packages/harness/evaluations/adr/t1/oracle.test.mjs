// Oráculo oculto de T1 (clasificación de riesgo en `phantom route`).
// Uso: ADR_WORKSPACE=<raíz del workspace> node --test oracle.test.mjs
// Cada aserción cita entre comillas la frase del objetivo que la justifica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, symlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const W = process.env.ADR_WORKSPACE;
if (!W) throw new Error('ADR_WORKSPACE es obligatorio');
const harness = file => import(pathToFileURL(path.join(W, 'packages/harness', file)).href);
const { route, parsePlan, planningPrompt } = await harness('src/routing.mjs');
const { contract } = await harness('src/contract.mjs');
const { snapshot } = await harness('src/workspace.mjs');
const { check } = await harness('src/checks.mjs');
const { fixture } = await harness('test/helpers.mjs');

// Copia del motor falso de test/routing.test.mjs (solo carriles inspect y direct):
// sustituye al modelo; tareas, checks, evidencia y admisión son los de producción.
function engine(f, { plan, calls = [] } = {}) {
  return async (store, id, options) => {
    const spec = store.task(id).contract, root = spec.workspace;
    calls.push({ id, lane: spec.lane });
    const run = store.begin(id, await snapshot(root), root);
    try {
      let summary = 'Cambio aplicado';
      if (spec.lane === 'inspect') summary = plan;
      const results = [];
      for (const item of spec.checks) results.push(await check(root, item, options.signal));
      const final = await snapshot(root);
      if (!results.every(r => r.passed)) return store.finish(run.id, 'blocked', 'Los checks fallaron');
      store.phase(run.id, 'verifying');
      store.evidence(run.id, { passed: true, snapshot: final.hash, checks: results.map(({ stdout, stderr, ...r }) => r) });
      return store.finish(run.id, 'completed', 'Fixture', { snapshot: final.hash, summary });
    } catch (error) {
      if (store.run(run.id).status !== 'running') throw error;
      return store.finish(run.id, 'blocked', error.message);
    }
  };
}

const input = (f, extra = {}) => ({ request: 'Corregir sum para sumar ambos números', workspace: f.root, model: 'claude-code/sonnet',
  scope: ['sum.mjs'], checks: [[process.execPath, '-e', '0']], maxTokens: 100000, ...extra });
const direct = (extra = {}) => ({ lane: 'direct', rationale: 'Cambio acotado', complexity: 'simple', scope: ['sum.mjs'], ...extra });
const withClass = (classification, extra = {}) => JSON.stringify(direct({ classification, ...extra }));
const changeTasks = f => f.store.list().filter(task => task.contract.lane !== 'inspect');
const allowed = { scope: ['sum.mjs', 'a.mjs', 'b.mjs'], checks: [{ name: 'check-1' }, { name: 'check-2' }] };
const DOC = 'docs/sum.md';

async function ws(t, { policy } = {}) {
  const f = await fixture(t);
  await mkdir(path.join(f.root, 'docs'));
  await writeFile(path.join(f.root, DOC), '# sum\n');
  if (policy) await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: policy }));
  return f;
}
const routeWith = (f, planText, extra = {}) => route(f.store, input(f, extra), { executor: engine(f, { plan: planText }) });

// --- parsePlan ---------------------------------------------------------------

test('parsePlan rechaza cualquier otra clave o valor de classification con invalid_plan', () => {
  // «Cualquier otra clave o valor es `invalid_plan`», aplicado a cada regla de forma.
  const many = n => Array.from({ length: n }, (_, i) => `razón ${i}`);
  const bad = [
    ['no objeto (string)', 'low'], ['no objeto (array)', []], ['null', null],
    ['clave extra', { risk: 'low', reasons: ['r'], mode: 'defined' }],
    ['risk desconocido', { risk: 'bajo', reasons: ['r'] }], ['risk ausente', { reasons: ['r'] }],
    ['reasons ausente', { risk: 'low' }], ['reasons vacío', { risk: 'low', reasons: [] }],
    ['6 reasons', { risk: 'low', reasons: many(6) }], ['reasons duplicadas', { risk: 'low', reasons: ['a', 'a'] }],
    ['reason vacía', { risk: 'low', reasons: [''] }], ['reason de 501', { risk: 'low', reasons: ['x'.repeat(501)] }],
    ['reason no string', { risk: 'low', reasons: [3] }], ['reasons no array', { risk: 'low', reasons: 'r' }],
    ['doc absoluto', { risk: 'low', reasons: ['r'], docs: ['/etc/passwd'] }],
    ['doc con ..', { risk: 'low', reasons: ['r'], docs: ['../fuera.md'] }],
    ['doc con .. interno', { risk: 'low', reasons: ['r'], docs: ['docs/../../fuera.md'] }],
    ['docs duplicados', { risk: 'low', reasons: ['r'], docs: ['a.md', 'a.md'] }],
    ['11 docs', { risk: 'low', reasons: ['r'], docs: Array.from({ length: 11 }, (_, i) => `d${i}.md`) }],
    ['doc no string', { risk: 'low', reasons: ['r'], docs: [1] }], ['docs no array', { risk: 'low', reasons: ['r'], docs: 'a.md' }],
  ];
  for (const [name, classification] of bad) {
    assert.throws(() => parsePlan(withClass(classification), allowed), e => e.message.startsWith('invalid_plan:'), name);
  }
});

test('classification solo se admite en direct y coordinated, nunca en inspect ni need_context', () => {
  // «Los planes `direct` y `coordinated` (nunca `inspect` ni `need_context`) admiten una clave opcional `classification`».
  const c = { risk: 'low', reasons: ['r'] };
  for (const raw of [{ lane: 'inspect', rationale: 'r', answer: 'a', classification: c }, { lane: 'need_context', rationale: 'r', questions: ['q'], classification: c }]) {
    assert.throws(() => parsePlan(JSON.stringify(raw), allowed), e => e.message.startsWith('invalid_plan:'), raw.lane);
  }
  const child = (key, file) => ({ key, goal: `Hacer ${key}`, scope: [file], checks: ['check-1'], interface: 'i', criteria: 'c' });
  const coordinated = { lane: 'coordinated', rationale: 'r', complexity: 'complex', scope: ['a.mjs', 'b.mjs'], children: [child('a', 'a.mjs'), child('b', 'b.mjs')], classification: { risk: 'medium', reasons: ['r'], docs: ['d.md'] } };
  assert.deepEqual(parsePlan(JSON.stringify(coordinated), allowed).classification, { risk: 'medium', reasons: ['r'], docs: ['d.md'] });
});

test('parsePlan devuelve {risk, reasons, docs}, con docs [] si falta, y admite los límites', () => {
  // «`parsePlan` devuelve `plan.classification = {risk, reasons, docs}` (`docs: []` si falta)».
  assert.deepEqual(parsePlan(withClass({ risk: 'high', reasons: ['r'] }), allowed).classification, { risk: 'high', reasons: ['r'], docs: [] });
  // «`reasons`: de 1 a 5 textos … de hasta 500 caracteres»; «`docs`: de 0 a 10 rutas relativas únicas».
  const reasons = ['a', 'b', 'c', 'd', 'x'.repeat(500)], docs = Array.from({ length: 10 }, (_, i) => `docs/d${i}.md`);
  for (const risk of ['low', 'medium', 'high']) {
    assert.deepEqual(parsePlan(withClass({ risk, reasons, docs }), allowed).classification, { risk, reasons, docs });
  }
  assert.deepEqual(parsePlan(withClass({ risk: 'low', reasons: ['r'], docs: [] }), allowed).classification, { risk: 'low', reasons: ['r'], docs: [] });
  // «Sin `classification` en el plan, nada cambia».
  assert.equal(parsePlan(JSON.stringify(direct()), allowed).classification ?? null, null);
});

// --- route --------------------------------------------------------------------

test('route lleva la clasificación al contrato con mode defined y expone risk', async t => {
  const f = await ws(t);
  const reasons = ['Cambio local en una función pura'];
  const result = await routeWith(f, withClass({ risk: 'low', reasons, docs: [DOC] }));
  assert.equal(result.stage, 'proposed', result.reason);
  // «El contrato lleva `classification: {mode: 'defined', risk, reasons, docs}`, y el resultado de `route` expone `risk`».
  assert.deepEqual(result.contract.classification, { mode: 'defined', risk: 'low', reasons, docs: [DOC] });
  assert.equal(result.risk, 'low');
  // T1 §3: «`contract()` admite el resultado».
  assert.doesNotThrow(() => contract(result.contract));
});

test('con --execute la tarea de cambio lleva la clasificación y el resultado expone risk', async t => {
  const f = await ws(t);
  const result = await routeWith(f, withClass({ risk: 'low', reasons: ['r'], docs: [DOC] }), { execute: true });
  assert.equal(result.stage, 'completed', result.reason);
  assert.equal(result.risk, 'low');
  assert.equal(f.store.task(result.task.id).contract.classification.risk, 'low');
});

test('coordinated también lleva la clasificación al contrato', async t => {
  // «Los planes `direct` y `coordinated` … admiten …»; «El contrato lleva `classification` …».
  const f = await ws(t);
  const child = (key, file, c) => ({ key, goal: `Hacer ${key}`, scope: [file], checks: [c], interface: 'i', criteria: 'c' });
  const plan = JSON.stringify({ lane: 'coordinated', rationale: 'r', complexity: 'complex', scope: ['a.mjs', 'b.mjs'],
    children: [child('a', 'a.mjs', 'check-1'), child('b', 'b.mjs', 'check-2')], requirements: ['a y b cooperan'],
    classification: { risk: 'medium', reasons: ['Dos módulos'], docs: [DOC] } });
  const result = await routeWith(f, plan, { scope: ['a.mjs', 'b.mjs'], checks: [[process.execPath, '-e', '0'], [process.execPath, '-e', '1-1']] });
  assert.equal(result.stage, 'proposed', result.reason);
  assert.equal(result.contract.lane, 'coordinated');
  assert.deepEqual(result.contract.classification, { mode: 'defined', risk: 'medium', reasons: ['Dos módulos'], docs: [DOC] });
  assert.equal(result.risk, 'medium');
});

test('sin docs, low sube a medium, añade una razón y exige el judge', async t => {
  // «sin `docs`, un riesgo `low` sube a `medium` y se añade una razón»; «con riesgo `medium` o `high` el judge es obligatorio».
  for (const docs of [undefined, []]) {
    const f = await ws(t);
    const classification = { risk: 'low', reasons: ['r1', 'r2'], ...(docs ? { docs } : {}) };
    const result = await routeWith(f, withClass(classification, { requirements: ['sum suma ambos argumentos'] }));
    assert.equal(result.stage, 'proposed', result.reason);
    assert.equal(result.risk, 'medium');
    assert.equal(result.contract.classification.risk, 'medium');
    assert.equal(result.contract.classification.reasons.length, 3);
    assert.deepEqual(result.contract.classification.docs, []);
    assert.ok(result.contract.judge, 'medium exige judge');
    assert.doesNotThrow(() => contract(result.contract));
  }
});

test('medium o high sin requirements es invalid_plan y no crea la tarea de cambio', async t => {
  // «con riesgo `medium` o `high` el judge es obligatorio: sin `requirements`, es `invalid_plan`»; «antes de crear nada».
  const cases = [{ risk: 'medium', reasons: ['r'], docs: [DOC] }, { risk: 'high', reasons: ['r'], docs: [DOC] }, { risk: 'low', reasons: ['r'] }];
  for (const classification of cases) {
    const f = await ws(t);
    const result = await routeWith(f, withClass(classification), { execute: true });
    assert.equal(result.stage, 'invalid_plan', JSON.stringify(classification));
    assert.equal(changeTasks(f).length, 0);
  }
});

test('con requirements, medium y high añaden el judge aunque el plan no lo pida', async t => {
  // «con riesgo `medium` o `high` el judge es obligatorio».
  for (const risk of ['medium', 'high']) {
    const f = await ws(t);
    const result = await routeWith(f, withClass({ risk, reasons: ['r'], docs: [DOC] }, { judge: false, requirements: ['sum suma'] }));
    assert.equal(result.stage, 'proposed', result.reason);
    assert.equal(result.risk, risk);
    assert.ok(result.contract.judge, `${risk} exige judge`);
  }
});

test('si el alcance toca judgeRequired el riesgo sube a high con una razón más', async t => {
  // «si el alcance toca rutas `judgeRequired`, el riesgo sube a `high` y se añade una razón».
  for (const risk of ['low', 'medium']) {
    const f = await ws(t, { policy: ['sum.mjs'] });
    const result = await routeWith(f, withClass({ risk, reasons: ['r'], docs: [DOC] }, { requirements: ['sum suma'] }));
    assert.equal(result.stage, 'proposed', result.reason);
    assert.equal(result.risk, 'high');
    assert.equal(result.contract.classification.risk, 'high');
    assert.equal(result.contract.classification.reasons.length, 2);
    assert.doesNotThrow(() => contract(result.contract));
  }
});

test('tras los dos pisos la lista de razones no pasa de 5', async t => {
  // «tras esos pisos, la lista de razones no pasa de 5».
  const f = await ws(t, { policy: ['sum.mjs'] });
  const reasons = ['a', 'b', 'c', 'd', 'e'];
  const result = await routeWith(f, withClass({ risk: 'low', reasons }, { requirements: ['sum suma'] }));
  assert.equal(result.stage, 'proposed', result.reason);
  assert.equal(result.risk, 'high');
  const got = result.contract.classification.reasons;
  assert.ok(got.length >= 1 && got.length <= 5, `razones: ${got.length}`);
  assert.doesNotThrow(() => contract(result.contract));
});

test('docs inexistentes, directorios o symlinks son invalid_plan antes de crear la tarea de cambio', async t => {
  // «cada ruta de `docs` debe ser un archivo regular, no un symlink, del workspace; si no, `invalid_plan`».
  const f = await ws(t);
  await symlink('sum.md', path.join(f.root, 'docs', 'enlace.md'));
  for (const doc of ['docs/falta.md', 'docs', 'docs/enlace.md']) {
    for (const execute of [false, true]) {
      const result = await routeWith(f, withClass({ risk: 'high', reasons: ['r'], docs: [doc] }, { requirements: ['q'] }), { execute });
      assert.equal(result.stage, 'invalid_plan', `${doc} execute=${execute}`);
      assert.equal(result.contract, undefined);
    }
  }
  assert.equal(changeTasks(f).length, 0);
});

test('sin classification en el plan nada cambia', async t => {
  // «Sin `classification` en el plan, nada cambia».
  const f = await ws(t);
  const plain = await routeWith(f, JSON.stringify(direct()));
  assert.equal(plain.stage, 'proposed', plain.reason);
  assert.equal(plain.contract.classification, undefined);
  assert.equal(plain.contract.judge, undefined);
  assert.equal(plain.risk ?? null, null);
  const done = await routeWith(f, JSON.stringify(direct()), { execute: true });
  assert.equal(done.stage, 'completed', done.reason);
  const g = await ws(t, { policy: ['sum.mjs'] });
  const required = await routeWith(g, JSON.stringify(direct({ requirements: ['Conserva sum'] })));
  assert.equal(required.stage, 'proposed', required.reason);
  assert.equal(required.contract.classification, undefined);
  assert.deepEqual(required.contract.judge.requirements, ['Conserva sum']);
});

test('el prompt del planificador incluye el formato de classification', () => {
  // «El prompt del planificador … incluye el formato».
  const prompt = planningPrompt({ request: 'Haz algo', scope: ['a.mjs'], checks: [{ name: 'check-1', argv: ['node', 'a.test.mjs'] }] });
  assert.match(prompt, /classification/);
});
