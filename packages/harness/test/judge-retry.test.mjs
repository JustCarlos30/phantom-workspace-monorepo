import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, appendFile } from 'node:fs/promises';
import { executeCoordinated } from '../src/coordination.mjs';
import { promptFor } from '../src/runtime.mjs';
import { contract } from '../src/contract.mjs';
import { phantomRecords } from '../src/ledger.mjs';
import { assignModels, parseModelPlan } from '../src/model-routing.mjs';
import { coordinationFixture, testExecutor, fixed } from './coordination-helpers.mjs';

// Rechazo dirigido en coordinated (coordination.retryChildren): ejecutor de hijos y judge falsos; checks, worktrees,
// integración, publicación y estados del padre son los de producción.
const HAIKU = { model: 'claude-code/haiku', variant: 'medium', tier: 1 };
const SONNET = { model: 'claude-code/sonnet', variant: 'high', tier: 2 };
const ladder = (extra = {}) => ({ ladder: [HAIKU, SONNET], maxSteps: 1, roundsPerStep: 1, on: ['checks_exhausted', 'judge_rejected'], carry: 'patch', ...extra });
const usage = n => ({ source: 'fixture', reports: [{ messageId: `judge-${n}`, provider: 'fixture', model: 'judge', tokens: { input: 10 * n, output: n }, cost: 0.01 }] });
// Cada ronda del judge recibe un mapa id -> status (por defecto met).
const judgeOf = rounds => {
  const calls = [];
  const judge = async input => {
    calls.push(input);
    const statuses = rounds[calls.length - 1] ?? {};
    return { verdicts: input.items.map(({ id }) => ({ id, status: statuses[id] ?? 'met', evidence: statuses[id] && statuses[id] !== 'met' ? `Objeción sobre ${id}: falta remitir por id` : `${id} correcto` })),
      summary: 'x', usage: usage(calls.length) };
  };
  return { judge, calls };
};

async function card(t, { retry = { maxRounds: 1 }, children = c => c, budget = {}, rounds, hooks = {} } = {}) {
  const f = await coordinationFixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, ...budget }, judge: { requirements: ['API y cliente cumplen juntos'] },
    coordination: { ...f.spec.coordination, children: f.spec.coordination.children.map(children), ...(retry ? { retryChildren: retry } : {}) } });
  const executions = [], { judge, calls } = judgeOf(rounds);
  const base = testExecutor(f, {
    ...hooks,
    // La repetición corrige su entrega: añade una línea sin romper el check del hijo.
    written: async (child, options) => {
      if (options.delegation.retry) await appendFile(path.join(child.contract.workspace, child.contract.scope[0]), `// corregido ${options.delegation.retry.round}\n`);
      await hooks.written?.(child, options);
    },
  });
  const executeChild = async (id, options) => { executions.push({ key: f.store.task(id).childKey, options }); return base(id, options); };
  const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild, judge });
  const events = f.store.events(task.id);
  return { f, task, result, executions, calls, run: f.store.run(result.latestRun), of: type => events.filter(e => e.type === type).map(e => e.data) };
}

test('rechazo dirigido: solo el hijo señalado se repite con la objeción y el conjunto pasa en la segunda ronda', async t => {
  const r = await card(t, { rounds: [{ goal: 'unmet', 'child:api': 'unmet' }, {}] });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.executions.map(e => e.key).sort(), ['api', 'api', 'client']);
  const retried = r.executions.filter(e => e.key === 'api')[1].options;
  assert.equal(retried.delegation.retry.round, 1);
  assert.equal(retried.delegation.retry.objection, 'Objeción sobre child:api: falta remitir por id');
  assert.equal(retried.delegation.input, r.of('child.delivery_accepted').find(d => d.key === 'api' && !d.retry).snapshot, 'parte de su entrega anterior');
  assert.deepEqual(r.of('child.retry_started').map(e => [e.key, e.round, e.decision, e.model, e.objection]),
    [['api', 1, 'same_model', 'fixture/fixture-model', 'Objeción sobre child:api: falta remitir por id']]);
  assert.deepEqual(r.of('child.retry_settled').map(e => [e.key, e.status]), [['api', 'completed']]);
  assert.deepEqual(r.of('judge.verdict').map(e => [e.passed, e.unmet, e.retryRound]), [[false, ['goal', 'child:api'], undefined], [true, [], 1]]);
  // El segundo judge ve la entrega corregida y lo publicado es la corrección completa (no apilada sobre la anterior).
  assert.equal(await readFile(path.join(r.f.root, 'api.mjs'), 'utf8'), `${fixed['api.mjs']}// corregido 1\n`);
  assert.equal(await readFile(path.join(r.f.root, 'client.mjs'), 'utf8'), fixed['client.mjs']);
  // Todos los veredictos quedan en el run, en usage y en el ledger; el hijo repetido cuenta sus dos intentos.
  assert.deepEqual(r.run.judges.map(j => [j.round, j.passed]), [[0, false], [1, true]]);
  const judged = r.run.usage.reports.filter(report => report.role === 'judge');
  assert.deepEqual(judged.map(report => report.messageId), ['judge-1', 'judge-2']);
  const api = r.f.store.task(r.run.children.find(c => c.key === 'api').taskId);
  assert.equal(r.run.usage.reports.filter(report => report.taskId === api.id).length, 2);
  assert.equal(r.run.childRetries.api, 1);
  const record = phantomRecords(r.f.store).find(row => row.sessionId === r.run.id);
  assert.equal(record.tokens.input, 10 * 1 + 10 * 2);
  assert.equal(record.judge, 'ran');
});

test('hijos no señalados: no se vuelven a ejecutar y su entrega y su intento se conservan', async t => {
  const r = await card(t, { rounds: [{ 'child:api': 'unmet' }, {}] });
  assert.equal(r.result.status, 'completed', r.result.reason);
  const client = r.f.store.task(r.run.children.find(c => c.key === 'client').taskId);
  const first = r.of('child.delivery_accepted').filter(d => d.key === 'client');
  assert.equal(first.length, 1);
  assert.equal(client.latestRun, first[0].runId);
  assert.equal(r.f.store.previousRuns(client.id, null).length, 1);
  assert.equal(r.executions.filter(e => e.key === 'client').length, 1);
});

test('sin hijo señalado (solo goal o req:*) se bloquea igual que hoy', async t => {
  const r = await card(t, { rounds: [{ goal: 'unmet', 'req:1': 'unverifiable' }] });
  assert.equal(r.result.status, 'blocked');
  assert.equal(r.result.reason, 'judge_rejected: requisitos sin acreditar: goal, req:1');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => e.reason), ['no_child']);
  assert.equal(r.executions.length, 2);
  assert.equal(r.calls.length, 1);
});

test('todos los hijos señalados se bloquea igual que hoy', async t => {
  const r = await card(t, { rounds: [{ 'child:api': 'unmet', 'child:client': 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.equal(r.result.reason, 'judge_rejected: requisitos sin acreditar: child:api, child:client');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => e.reason), ['all_children']);
  assert.equal(r.executions.length, 2);
});

test('margen agotado: tras maxRounds repeticiones el nuevo rechazo bloquea con su razón', async t => {
  const r = await card(t, { rounds: [{ goal: 'unmet', 'child:api': 'unmet' }, { goal: 'unmet', 'child:api': 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.equal(r.result.reason, 'judge_rejected: requisitos sin acreditar: goal, child:api');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => [e.reason, e.round, e.maxRounds]), [['rounds_exhausted', 2, 1]]);
  assert.equal(r.executions.filter(e => e.key === 'api').length, 2);
  assert.equal(r.calls.length, 2);
  // Ambos veredictos (los dos rechazos) quedan contados.
  assert.deepEqual(r.run.judges.map(j => j.passed), [false, false]);
  assert.deepEqual(r.run.usage.reports.filter(report => report.role === 'judge').map(report => report.messageId), ['judge-1', 'judge-2']);
});

test('margen agotado por presupuesto del padre: sin turnos no se repite y se bloquea con la razón de hoy', async t => {
  // testExecutor consume un turno por hijo: con maxTurns 2 el padre ya no tiene margen.
  const r = await card(t, { budget: { maxTurns: 2 }, rounds: [{ 'child:api': 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.equal(r.result.reason, 'judge_rejected: requisitos sin acreditar: child:api');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => e.reason), ['budget']);
  assert.equal(r.executions.length, 2);
});

test('un hijo del que depende otro no se repite (sus dependientes partieron de su entrega)', async t => {
  const r = await card(t, { children: c => c.key === 'client' ? { ...c, dependencies: ['api'] } : c, rounds: [{ 'child:api': 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => [e.reason, e.children]), [['has_dependents', ['api']]]);
});

test('compatibilidad: sin retryChildren el rechazo que señala un hijo bloquea como hoy, sin eventos nuevos', async t => {
  const r = await card(t, { retry: null, rounds: [{ 'child:api': 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.equal(r.result.reason, 'judge_rejected: requisitos sin acreditar: child:api');
  assert.equal(r.executions.length, 2);
  for (const type of ['coordination.retry_denied', 'child.retry_started', 'child.retry_settled']) assert.deepEqual(r.of(type), [], type);
  assert.equal(r.run.childRetries, undefined);
});

test('modelo de la repetición: sin rondas restantes en el peldaño sube uno; con rondas restantes repite en el mismo', async t => {
  // El hijo api declara la escalera; su primer intento consumió una ronda en el peldaño 0.
  const rounds = [{ 'child:api': 'unmet' }, {}];
  // La medición de rondas la registra el runtime real; aquí se fija en el intento anterior antes de decidir.
  for (const [maxRepairs, decision, rung, model, priorEscalations] of [[0, 'next_rung', 1, SONNET.model, 1], [1, 'same_rung', 0, HAIKU.model, 0]]) {
    const f = await coordinationFixture(t);
    const children = f.spec.coordination.children.map(c => c.key === 'api' ? { ...c, model: HAIKU.model, variant: HAIKU.variant, escalation: ladder(), budget: { ...c.budget, maxRepairs } } : c);
    const task = f.store.create({ ...f.spec, judge: { requirements: ['r'] }, coordination: { ...f.spec.coordination, children, retryChildren: { maxRounds: 1 } } });
    const { judge } = judgeOf(rounds), seen = [];
    const base = testExecutor(f, { written: async (child, options) => {
      const runId = f.store.task(child.id).latestRun;
      if (options.delegation.retry) await appendFile(path.join(child.contract.workspace, 'api.mjs'), '// corregido\n');
      else if (child.childKey === 'api') f.store.patchRun(runId, { rung: 0, escalations: 0, models: [{ round: 0, rung: 0, model: HAIKU.model, variant: HAIKU.variant, tokens: 5 }] });
    } });
    const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, judge,
      executeChild: async (id, options) => { seen.push(options); return base(id, options); } });
    assert.equal(result.status, 'completed', result.reason);
    const retried = seen.find(options => options.delegation.retry);
    assert.deepEqual([retried.startRung, retried.priorEscalations], [rung, priorEscalations], `maxRepairs ${maxRepairs}`);
    const started = f.store.events(task.id).find(e => e.type === 'child.retry_started').data;
    assert.deepEqual([started.decision, started.rung, started.model], [decision, rung, model]);
  }
});

test('reutilización: tras un bloqueo con un hijo repetido, el siguiente intento de la card reutiliza su entrega corregida', async t => {
  const r = await card(t, { rounds: [{ 'child:api': 'unmet' }, { goal: 'unmet' }] });
  assert.equal(r.result.status, 'blocked');
  assert.deepEqual(r.of('coordination.retry_denied').map(e => e.reason), ['rounds_exhausted']);
  const executions = [];
  const base = testExecutor(r.f);
  const second = await executeCoordinated(r.f.store, r.task.id, { artifacts: path.join(r.f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null,
    executeChild: async (id, options) => { executions.push(id); return base(id, options); }, judge: judgeOf([{}]).judge });
  assert.equal(second.status, 'completed', second.reason);
  assert.deepEqual(executions, [], 'ambas entregas se reutilizan, incluida la repetida');
  assert.equal(await readFile(path.join(r.f.root, 'api.mjs'), 'utf8'), `${fixed['api.mjs']}// corregido 1\n`);
});

test('archivo de modelos: retryChildren solo en coordinated y assignModels lo escribe en la card con judge', () => {
  const doc = (judge, lane = 'coordinated') => ({ version: 1, models: { s: { id: 'claude-code/sonnet', tier: 2 } }, lanes: { [lane]: { judge: { model: 's', ...judge } } } });
  assert.deepEqual(parseModelPlan(doc({ retryChildren: true })).lanes.coordinated.judge.retryChildren, { maxRounds: 1 });
  assert.deepEqual(parseModelPlan(doc({ retryChildren: { maxRounds: 2 } })).lanes.coordinated.judge.retryChildren, { maxRounds: 2 });
  assert.equal(parseModelPlan(doc({ retryChildren: false })).lanes.coordinated.judge.retryChildren, undefined);
  for (const [judge, lane, key] of [[{ retryChildren: { maxRounds: 3 } }, 'coordinated', 'retryChildren.maxRounds'], [{ retryChildren: { otra: 1 } }, 'coordinated', 'retryChildren.otra'],
    [{ retryChildren: true }, 'direct', 'solo se aplica en coordinated']]) {
    assert.throws(() => parseModelPlan(doc(judge, lane)), error => error.message.startsWith('models_invalid') && error.message.includes(key), key);
  }
  const spec = { goal: 'x', lane: 'coordinated', workspace: '/tmp/x', scope: ['a.mjs', 'b.mjs'], checks: [{ name: 'c', argv: ['node', 'c.mjs'] }], budget: { maxRepairs: 0 },
    coordination: { children: ['a', 'b'].map(key => ({ key, goal: key, scope: [`${key}.mjs`], checks: [{ name: key, argv: ['node', `${key}.mjs`] }] })) } };
  const plan = parseModelPlan(doc({ retryChildren: true }));
  const routed = assignModels({ ...spec, judge: { requirements: [] } }, { plan });
  assert.deepEqual(routed.coordination.retryChildren, { maxRounds: 1 });
  assert.deepEqual(contract(routed).coordination.retryChildren, { maxRounds: 1 });
  assert.equal(assignModels(spec, { plan }).coordination.retryChildren, undefined, 'sin judge no hay rechazo que dirigir');
  assert.equal(assignModels({ ...spec, judge: { requirements: [] } }, { plan: parseModelPlan(doc({})) }).coordination.retryChildren, undefined);
  assert.throws(() => contract({ ...spec, coordination: { ...spec.coordination, retryChildren: { maxRounds: 1 } } }), /retryChildren requiere judge/);
  assert.throws(() => contract({ ...spec, judge: {}, coordination: { ...spec.coordination, retryChildren: { maxRounds: 3 } } }), /maxRounds/);
});

test('el prompt del hijo repetido lleva la objeción textual del judge; sin repetición no cambia', () => {
  const spec = { goal: 'x', lane: 'direct', scope: ['api.mjs'], checks: [], budget: {} };
  const text = promptFor(spec, { delegation: { key: 'api', retry: { round: 1, objection: 'Falta remitir a phantom-resolver por id' } } });
  assert.match(text, /Repetición dirigida 1: el judge del conjunto rechazó tu entrega anterior/);
  assert.match(text, /"Falta remitir a phantom-resolver por id"/);
  assert.doesNotMatch(promptFor(spec, { delegation: { key: 'api' } }), /Repetición dirigida/);
});
