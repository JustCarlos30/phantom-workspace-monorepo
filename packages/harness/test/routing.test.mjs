import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, lstat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { cliFile } from '../src/package-info.mjs';
import { fixture } from './helpers.mjs';
import { coordinationFixture, testExecutor } from './coordination-helpers.mjs';
import { route, parsePlan, splitBudget, planningPrompt } from '../src/routing.mjs';
import { executeCoordinated } from '../src/coordination.mjs';
import { snapshot } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { contract } from '../src/contract.mjs';

const SUM_OK = 'export const sum = (a, b) => a + b;\n';
const SUM_BAD = 'export const sum = (a, b) => a - b;\n';

// Sustituye solo al motor: tareas, checks, evidencia, admisión y coordinación son los de producción.
function engine(f, { plan, calls = [], change = SUM_OK, judge } = {}) {
  return async (store, id, options) => {
    const spec = store.task(id).contract, root = spec.workspace;
    calls.push({ id, lane: spec.lane, model: options.model, variant: options.variant });
    if (spec.lane === 'coordinated') {
      return executeCoordinated(store, id, { artifacts: path.join(f.home, 'artifacts'), model: options.model, knowledge: null, skills: null, executeChild: testExecutor(f), judge });
    }
    const run = store.begin(id, await snapshot(root), root);
    try {
      options.signal?.throwIfAborted();
      let summary = 'Cambio aplicado';
      if (spec.lane === 'inspect') {
        summary = typeof plan === 'function' ? plan(spec) : plan;
        if (summary instanceof Error) throw summary;
      } else for (const file of spec.scope) await writeFile(path.join(root, file), change);
      const results = [];
      for (const item of spec.checks) results.push(await check(root, item, options.signal));
      const final = await snapshot(root);
      if (!results.every(r => r.passed)) return store.finish(run.id, 'blocked', 'Los checks fallaron');
      store.phase(run.id, 'verifying');
      store.evidence(run.id, { passed: true, snapshot: final.hash, checks: results.map(({ stdout, stderr, ...r }) => r) });
      store.patchRun(run.id, { usage: { reports: [{ messageId: run.id, cost: 0, tokens: { total: 7 } }] } });
      return store.finish(run.id, 'completed', 'Fixture', { snapshot: final.hash, summary });
    } catch (error) {
      if (store.run(run.id).status !== 'running') throw error;
      return store.finish(run.id, options.signal?.aborted ? 'cancelled' : 'blocked', error.message);
    }
  };
}

const input = (f, extra = {}) => ({ request: 'Corregir sum para sumar ambos números', workspace: f.root, model: 'claude-code/sonnet',
  scope: ['sum.mjs'], checks: [[process.execPath, 'check.mjs']], maxTokens: 100000, ...extra });
const directPlan = (extra = {}) => JSON.stringify({ lane: 'direct', rationale: 'Cambio acotado', complexity: 'simple', scope: ['sum.mjs'], ...extra });
const changeTasks = f => f.store.list().filter(task => task.contract.lane !== 'inspect');
const decisions = (f, taskId) => f.store.events(taskId).filter(event => event.type === 'routing.decision');

test('direct simple sin --execute propone un contrato válido y no crea tarea de cambio', async t => {
  const f = await fixture(t), calls = [];
  const result = await route(f.store, input(f), { executor: engine(f, { plan: directPlan(), calls }), run: { artifacts: path.join(f.home, 'artifacts') } });
  assert.equal(result.stage, 'proposed'); assert.equal(result.ok, true);
  assert.equal(result.lane, 'direct');
  assert.deepEqual(calls.map(c => c.lane), ['inspect']);
  assert.equal(changeTasks(f).length, 0);
  assert.equal(result.contract.model, 'claude-code/haiku');
  assert.equal(result.contract.judge, undefined);
  assert.equal(result.contract.budget.maxTokens, 90000);
  assert.deepEqual(result.budget, { requested: 100000, planning: 10000, execution: 90000, judge: { maxTokens: 90000, countedInRequested: false } });
  assert.deepEqual(result.contract.checks.map(c => [c.name, c.argv]), [['check-1', [process.execPath, 'check.mjs']]]);
  const planTask = f.store.task(result.planning.taskId), spec = planTask.contract;
  assert.equal(planTask.status, 'completed');
  assert.equal(spec.lane, 'inspect'); assert.deepEqual(spec.scope, []); assert.deepEqual(spec.checks, []); assert.equal(spec.shell, undefined);
  assert.equal(spec.model, 'claude-code/haiku'); assert.equal(spec.budget.maxTokens, 10000);
  assert.equal(result.planning.usage.reports[0].tokens.total, 7);
  const [decision] = decisions(f, planTask.id);
  assert.equal(decision.data.stage, 'proposed'); assert.equal(decision.data.contract.lane, 'direct');
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), SUM_BAD);
});

test('route con OpenCode (openrouter/*): planifica con el mismo modelo, sin imponer low ni variantes de Claude', async t => {
  const f = await fixture(t), calls = [], model = 'openrouter/anthropic/claude-haiku-4.5';
  const proposed = await route(f.store, input(f, { model, plannerVariant: 'minimal', judgeVariant: 'thinking' }), { executor: engine(f, { plan: directPlan(), calls }) });
  assert.equal(proposed.stage, 'proposed', proposed.reason);
  assert.equal(proposed.contract.model, model);
  assert.deepEqual(calls, [{ id: proposed.planning.taskId, lane: 'inspect', model, variant: 'minimal' }]);
  const executed = await route(f.store, input(f, { model, execute: true }), { executor: engine(f, { plan: directPlan(), calls }) });
  assert.equal(executed.stage, 'completed', executed.reason);
  assert.equal(calls.at(-1).lane, 'direct');
  assert.equal(calls.at(-1).variant, undefined, 'en OpenCode no se impone low: cada modelo tiene sus variantes');
});

test('direct complejo usa el modelo de ejecución solicitado', async t => {
  const f = await fixture(t);
  const result = await route(f.store, input(f, { plannerModel: 'claude-code/haiku' }), { executor: engine(f, { plan: directPlan({ complexity: 'complex' }) }) });
  assert.equal(result.stage, 'proposed');
  assert.equal(result.contract.model, 'claude-code/sonnet');
});

test('plannerVariant llega al planificador y sin ella no se declara variante', async t => {
  const f = await fixture(t), calls = [];
  await route(f.store, input(f, { plannerVariant: 'high' }), { executor: engine(f, { plan: directPlan(), calls }) });
  assert.equal(calls[0].lane, 'inspect'); assert.equal(calls[0].variant, 'high');
  const g = await fixture(t), sin = [];
  await route(g.store, input(g), { executor: engine(g, { plan: directPlan(), calls: sin }) });
  assert.equal(sin[0].variant, undefined);
  await assert.rejects(route(f.store, input(f, { plannerVariant: 'turbo' }), { executor: engine(f, { plan: directPlan() }) }), /claude_code_variant: turbo/);
});

test('--execute crea la tarea vinculada, la ejecuta con el controlador y registra eventos', async t => {
  const f = await fixture(t), calls = [];
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: directPlan(), calls }) });
  assert.equal(result.stage, 'completed', result.reason); assert.equal(result.ok, true);
  assert.deepEqual(calls.map(c => [c.lane, c.model, c.variant]), [['inspect', 'claude-code/haiku', undefined], ['direct', 'claude-code/haiku', 'low']]);
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), SUM_OK);
  const [created] = changeTasks(f);
  assert.equal(created.id, result.task.id); assert.equal(created.status, 'completed');
  assert.equal(created.contract.budget.maxTokens, 90000);
  const origin = f.store.events(created.id).find(event => event.type === 'routing.origin');
  assert.equal(origin.data.planningTaskId, result.planning.taskId);
  assert.deepEqual(decisions(f, result.planning.taskId).map(event => event.data.stage), ['created']);
  assert.equal(decisions(f, result.planning.taskId)[0].data.taskId, created.id);
  assert.equal(f.store.task(result.planning.taskId).status, 'completed');
});

test('--execute con checks fallidos queda blocked, sugiere reintento con el mismo ID y no marca completed', async t => {
  const f = await fixture(t);
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: directPlan(), change: SUM_BAD }) });
  assert.equal(result.stage, 'blocked'); assert.equal(result.ok, false);
  assert.equal(result.task.status, 'blocked');
  assert.equal(result.retry, `phantom run ${result.task.id}`);
  assert.equal(f.store.task(result.planning.taskId).status, 'completed');
});

test('una consulta se responde sin escrituras ni tarea de cambio, incluso con --execute', async t => {
  const f = await fixture(t);
  const plan = JSON.stringify({ lane: 'inspect', rationale: 'Solo lectura', answer: 'sum resta en lugar de sumar' });
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan }) });
  assert.equal(result.stage, 'answered'); assert.equal(result.ok, true);
  assert.equal(result.answer, 'sum resta en lugar de sumar');
  assert.equal(result.contract, undefined);
  assert.equal(changeTasks(f).length, 0);
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), SUM_BAD);
});

test('la incertidumbre devuelve needs_input con preguntas y exit no exitoso', async t => {
  const f = await fixture(t);
  const plan = JSON.stringify({ lane: 'need_context', rationale: 'Falta el formato', questions: ['¿Qué formato de salida?'] });
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan }) });
  assert.equal(result.stage, 'needs_input'); assert.equal(result.ok, false);
  assert.deepEqual(result.questions, ['¿Qué formato de salida?']);
  assert.equal(changeTasks(f).length, 0);
});

test('sin scope ni checks autorizados solo se admite inspect o need_context', async t => {
  const f = await fixture(t);
  const result = await route(f.store, input(f, { scope: [], checks: [], execute: true }), { executor: engine(f, { plan: directPlan() }) });
  assert.equal(result.stage, 'invalid_plan'); assert.match(result.reason, /solo se admite inspect o need_context/);
  assert.equal(changeTasks(f).length, 0);
  const prompt = f.store.task(result.planning.taskId).contract.goal;
  assert.match(prompt, /No hay scope y checks autorizados/);
  assert.match(prompt, /DATO/);
});

test('coordinated válido con dependencias asigna checks por hijo, conserva los conjuntos y completa', async t => {
  const f = await coordinationFixture(t);
  const plan = JSON.stringify({ lane: 'coordinated', rationale: 'API y cliente separables', complexity: 'complex', scope: ['api.mjs', 'client.mjs'], children: [
    { key: 'api', goal: 'Devolver value 42', scope: ['api.mjs'], checks: ['check-1'], interface: 'readValue() -> {value}', criteria: 'api-check pasa' },
    { key: 'client', goal: 'Leer payload.value', scope: ['client.mjs'], checks: ['check-2'], dependencies: ['api'], interface: 'valueOf(payload)', criteria: 'client-check pasa' },
  ] });
  const checks = ['api-check.mjs', 'client-check.mjs', 'check.mjs'].map(file => [process.execPath, file]);
  const calls = [];
  const result = await route(f.store, { request: 'Integrar API y cliente', workspace: f.root, model: 'claude-code/sonnet', scope: ['api.mjs', 'client.mjs'], checks, maxTokens: 100000, execute: true },
    { executor: engine(f, { plan, calls }) });
  assert.equal(result.stage, 'completed', result.reason);
  assert.equal(result.lane, 'coordinated');
  const spec = f.store.task(result.task.id).contract;
  assert.deepEqual(spec.checks.map(c => c.name), ['check-1', 'check-2', 'check-3']);
  assert.deepEqual(spec.coordination.children.map(c => [c.key, c.checks.map(x => x.name), c.dependencies, c.budget.maxTokens, c.model]),
    [['api', ['check-1'], [], 45000, 'claude-code/sonnet'], ['client', ['check-2'], ['api'], 45000, 'claude-code/sonnet']]);
  assert.match(spec.coordination.children[0].goal, /Interfaz: readValue/);
  assert.equal(await readFile(path.join(f.root, 'client.mjs'), 'utf8'), 'export function valueOf(payload) { return payload.value; }\n');
});

test('coordinated con varios hijos propone un padre coherente con la suma de sus hijos y conserva reparto de tokens, timeouts y modelos', async t => {
  const f = await coordinationFixture(t);
  const scope = ['api.mjs', 'client.mjs', 'extra.mjs'];
  const child = (key, file, check) => ({ key, goal: `Entregar ${key}`, scope: [file], checks: [check], interface: `${key}()`, criteria: `${key} pasa` });
  const plan = JSON.stringify({ lane: 'coordinated', rationale: 'Tres entregas separables', complexity: 'complex', scope,
    children: [child('api', 'api.mjs', 'check-1'), child('client', 'client.mjs', 'check-2'), child('extra', 'extra.mjs', 'check-3')] });
  const checks = ['api-check.mjs', 'client-check.mjs', 'check.mjs'].map(file => [process.execPath, file]);
  const result = await route(f.store, { request: 'Integrar tres piezas', workspace: f.root, model: 'claude-code/sonnet', scope, checks, maxTokens: 100000 }, { executor: engine(f, { plan }) });
  assert.equal(result.stage, 'proposed', result.reason);
  const spec = contract(result.contract);
  assert.deepEqual(spec.coordination.children.map(c => [c.budget.maxTurns, c.budget.maxTools, c.budget.maxTokens, c.budget.timeoutMs, c.model]), Array(3).fill([30, 100, 30000, 900000, 'claude-code/sonnet']));
  assert.deepEqual([spec.budget.maxTurns, spec.budget.maxTools, spec.budget.maxTokens, spec.budget.timeoutMs, spec.budget.maxRepairs, spec.model], [90, 300, 90000, 1800000, 0, 'claude-code/sonnet']);
  assert.deepEqual((result.warnings ?? []).filter(w => /tope agregado/.test(w)), []);
});

test('el judge se añade con requisitos del plan cuando se pide o la política lo exige, y no por defecto', async t => {
  const f = await fixture(t);
  const requested = await route(f.store, input(f), { executor: engine(f, { plan: directPlan({ judge: true, requirements: ['sum suma ambos argumentos'] }) }) });
  assert.equal(requested.stage, 'proposed');
  assert.deepEqual(requested.contract.judge.requirements, ['sum suma ambos argumentos']);
  assert.equal(requested.contract.judge.model, 'claude-code/sonnet');
  assert.equal(requested.contract.judge.budget.maxTokens, 90000);
  const missing = await route(f.store, input(f), { executor: engine(f, { plan: directPlan({ judge: true }) }) });
  assert.equal(missing.stage, 'invalid_plan'); assert.match(missing.reason, /requirements concretos/);
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['sum.mjs'] }));
  const required = await route(f.store, input(f), { executor: engine(f, { plan: directPlan({ requirements: ['Conserva la exportación sum'] }) }) });
  assert.equal(required.stage, 'proposed');
  assert.deepEqual(required.contract.judge.requirements, ['Conserva la exportación sum']);
  const unmet = await route(f.store, input(f), { executor: engine(f, { plan: directPlan() }) });
  assert.equal(unmet.stage, 'invalid_plan');
});

const allowed = { scope: ['a.mjs', 'b.mjs', 'c.mjs'], checks: [{ name: 'check-1' }, { name: 'check-2' }] };
const child = (key, extra = {}) => ({ key, goal: `Hacer ${key}`, scope: [`${key}.mjs`], checks: ['check-1'], interface: 'i', criteria: 'c', ...extra });
const coordinated = (children, extra = {}) => JSON.stringify({ lane: 'coordinated', rationale: 'r', complexity: 'complex', scope: children.flatMap(c => c.scope), children, ...extra });

test('parsePlan rechaza inyección de scope, checks, claves y planes incoherentes', () => {
  const cases = [
    [directPlan({ scope: ['/etc/passwd'] }), /fuera de lo autorizado/],
    [directPlan({ scope: ['../x.mjs'] }), /fuera de lo autorizado/],
    [directPlan({ argv: ['rm', '-rf', '/'] }), /clave desconocida: argv/],
    [directPlan({ checks: ['check-1'] }), /clave desconocida: checks/],
    [directPlan({ shell: { commands: ['rm -rf /'] } }), /clave desconocida: shell/],
    [directPlan({ model: 'otro/modelo' }), /clave desconocida: model/],
    [directPlan({ workspace: '/tmp' }), /clave desconocida: workspace/],
    [directPlan({ complexity: 'media' }), /complexity/],
    [coordinated([child('a'), child('b', { checks: ['rm -rf /'] })]), /fuera de lo autorizado/],
    [coordinated([child('a'), child('b', { checks: [] })]), /checks requiere/],
    [coordinated([child('a'), child('b', { argv: ['x'] })]), /clave de hijo desconocida: argv/],
    [coordinated([child('a'), child('b', { model: 'x/y' })]), /clave de hijo desconocida: model/],
    [coordinated([child('a'), child('b', { scope: ['a.mjs'] })], { scope: ['a.mjs'] }), /solapados/],
    [coordinated([child('a')]), /de 2 a 8 hijos/],
    [coordinated([child('a'), child('b')], { scope: ['a.mjs'] }), /unión de los scopes/],
    [coordinated([child('a'), child('b')], { complexity: 'simple' }), /coordinated requiere complexity complex/],
    [coordinated([child('a', { dependencies: ['zzz'] }), child('b')]), /dependencia desconocida/],
    [coordinated([child('a', { dependencies: ['b'] }), child('b', { dependencies: ['a'] })]), /ciclo/],
    [coordinated([child('a', { interface: '' }), child('b')]), /interface/],
    [coordinated([child('a'), child('a')], { scope: ['a.mjs'] }), /key única/],
    ['sin json', /falta un objeto JSON/],
    ['{ no es json }', /JSON inválido/],
    [JSON.stringify({ lane: 'otro', rationale: 'r' }), /lane debe ser/],
    [JSON.stringify({ lane: 'inspect' }), /rationale/],
  ];
  for (const [text, pattern] of cases) assert.throws(() => parsePlan(text, allowed), error => pattern.test(error.message) && error.message.startsWith('invalid_plan:'), `${text} debía rechazarse con ${pattern}`);
  const valid = parsePlan(coordinated([child('a'), child('b', { dependencies: ['a'], checks: ['check-1', 'check-2'] })]), allowed);
  assert.equal(valid.children.length, 2);
});

test('la inyección de scope en route se rechaza sin crear tarea de cambio', async t => {
  const f = await fixture(t);
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: directPlan({ scope: ['check.mjs'] }) }) });
  assert.equal(result.stage, 'invalid_plan'); assert.match(result.reason, /fuera de lo autorizado: check\.mjs/);
  assert.equal(changeTasks(f).length, 0);
  assert.equal(decisions(f, result.planning.taskId)[0].data.stage, 'invalid_plan');
});

test('la admisión (contract + lintContract) no se omite ni con --execute', async t => {
  const f = await fixture(t), calls = [];
  const result = await route(f.store, input(f, { scope: ['sum.mjs/child.mjs'], execute: true }), { executor: engine(f, { plan: directPlan({ scope: ['sum.mjs/child.mjs'] }), calls }) });
  assert.equal(result.stage, 'admission_rejected'); assert.equal(result.ok, false);
  assert.match(result.reason, /Admisión de contrato:\nscope sum\.mjs\/child\.mjs: El directorio padre no es un directorio/);
  assert.equal(changeTasks(f).length, 0);
  assert.deepEqual(calls.map(call => call.lane), ['inspect']);
  assert.equal(decisions(f, result.planning.taskId)[0].data.stage, 'admission_rejected');
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), SUM_BAD);
});

test('routing admite archivos con padres faltantes, ejecuta lint y no crea directorios al proponer', async t => {
  const f = await fixture(t), calls = [], scope = ['falta/deep/sum.mjs'];
  const result = await route(f.store, input(f, { scope, checks: [[process.execPath, '--test', 'sum.test.mjs']] }),
    { executor: engine(f, { plan: directPlan({ scope }), calls }) });
  assert.equal(result.stage, 'proposed', result.reason); assert.equal(result.ok, true);
  assert.deepEqual(result.contract.scope, scope);
  assert.deepEqual(result.warnings, ['check check-1: tests sin timeoutMs explícito (default 30 s)']);
  assert.deepEqual(calls.map(call => call.lane), ['inspect']);
  assert.equal(changeTasks(f).length, 0);
  assert.equal(decisions(f, result.planning.taskId)[0].data.stage, 'proposed');
  await assert.rejects(lstat(path.join(f.root, 'falta')), { code: 'ENOENT' });
});

test('route propone un archivo anidado sin padres y la admisión no crea nada', async t => {
  const f = await fixture(t), calls = [];
  const scope = ['nuevo/mas/sum.mjs'];
  const result = await route(f.store, input(f, { scope }), { executor: engine(f, { plan: directPlan({ scope }), calls }) });
  assert.equal(result.stage, 'proposed', result.reason);
  assert.equal(result.ok, true);
  assert.deepEqual(result.contract.scope, scope);
  assert.deepEqual(calls.map(c => c.lane), ['inspect']);
  assert.equal(changeTasks(f).length, 0);
  await assert.rejects(lstat(path.join(f.root, 'nuevo')), { code: 'ENOENT' });
});

test('un fallo del planificador o un JSON inválido no crean tarea de cambio', async t => {
  const f = await fixture(t);
  const failed = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: new Error('motor caído') }) });
  assert.equal(failed.stage, 'planning_failed'); assert.equal(failed.ok, false); assert.match(failed.reason, /motor caído/);
  const garbage = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: 'No sé qué hacer' }) });
  assert.equal(garbage.stage, 'invalid_plan'); assert.match(garbage.reason, /falta un objeto JSON/);
  const thrown = await route(f.store, input(f, { execute: true }), { executor: async () => { throw new Error('boom'); } });
  assert.equal(thrown.stage, 'planning_failed');
  assert.equal(changeTasks(f).length, 0);
  assert.equal(f.store.list().length, 3);
});

test('la cancelación se propaga al planificador y no crea tarea de cambio', async t => {
  const f = await fixture(t), controller = new AbortController();
  controller.abort(new Error('Cancelado por el usuario'));
  const result = await route(f.store, input(f, { execute: true }), { executor: engine(f, { plan: directPlan() }), run: { signal: controller.signal } });
  assert.equal(result.stage, 'cancelled'); assert.equal(result.ok, false);
  assert.equal(f.store.task(result.planning.taskId).status, 'cancelled');
  assert.equal(changeTasks(f).length, 0);
});

test('presupuesto y modelos inválidos se rechazan antes de crear nada', async t => {
  const f = await fixture(t), executor = async () => { throw new Error('no debe ejecutarse'); };
  for (const [extra, pattern] of [
    [{ maxTokens: undefined }, /--max-tokens/], [{ maxTokens: 0 }, /--max-tokens/], [{ maxTokens: 13999 }, /--max-tokens/],
    [{ maxTokens: 100000001 }, /--max-tokens/], [{ maxTokens: NaN }, /--max-tokens/], [{ maxTokens: 1.5 }, /--max-tokens/],
    [{ model: 'anthropic/claude-3' }, /no es un modelo ejecutable/], [{ model: 'sin-proveedor' }, /--model/], [{ model: undefined }, /--model/],
    [{ plannerModel: 'codex/mini' }, /--planner-model/], [{ model: 'openrouter/qwen/qwen3', variant: 'low', judgeModel: 'claude-code/opus', judgeVariant: 'turbo' }, /claude_code_variant/],
    [{ request: '  ' }, /petición/], [{ checks: [['']] }, /argv/], [{ checks: ['node check.mjs'] }, /argv/], [{ scope: ['../fuera.mjs'] }, /ruta exacta|inválida/],
  ]) await assert.rejects(route(f.store, input(f, extra), { executor }), pattern, JSON.stringify(extra));
  assert.equal(f.store.list().length, 0);
});

test('splitBudget reserva planificación acotada dentro de N', () => {
  assert.deepEqual(splitBudget(14000), { requested: 14000, planning: 4000, execution: 10000 });
  assert.deepEqual(splitBudget(100000), { requested: 100000, planning: 10000, execution: 90000 });
  assert.deepEqual(splitBudget(1000000), { requested: 1000000, planning: 40000, execution: 960000 });
});

test('el prompt del planificador solo lista checks autorizados y trata el repositorio como dato', () => {
  const prompt = planningPrompt({ request: 'Haz algo', scope: ['a.mjs'], checks: [{ name: 'check-1', argv: ['node', 'a.test.mjs'] }] });
  assert.match(prompt, /solo lectura/); assert.match(prompt, /DATO/);
  assert.match(prompt, /"name":"check-1","argv":\["node","a\.test\.mjs"\]/);
  assert.match(prompt, /No inventes comandos, checks, rutas, modelos/);
});

test('la CLI route valida modelo, presupuesto y flags propios sin llamar a ningún proveedor', async t => {
  const f = await fixture(t), data = path.join(f.home, 'cli-state');
  const run = args => { try { execFileSync(process.execPath, [cliFile, ...args, '--data', data], { encoding: 'utf8', stdio: 'pipe' }); } catch (error) { return error; } assert.fail('debía fallar'); };
  const base = ['route', 'Corregir sum', '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify([process.execPath, 'check.mjs'])];
  assert.match(run([...base, '--model', 'anthropic/claude-3', '--max-tokens', '50000']).stderr, /no es un modelo ejecutable/);
  assert.match(run([...base, '--model', 'claude-code/sonnet']).stderr, /--max-tokens/);
  assert.match(run([...base, '--model', 'claude-code/sonnet', '--max-tokens', '12']).stderr, /--max-tokens/);
  assert.match(run(['list', '--execute']).stderr, /solo se utilizan con route/);
  assert.match(run(['do', 'x', '--workspace', f.root, '--planner-model', 'claude-code/haiku']).stderr, /solo se utilizan con route/);
  assert.equal(run(['route', '--workspace', f.root]).status, 1);
});
