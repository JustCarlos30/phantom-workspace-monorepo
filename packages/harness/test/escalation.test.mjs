import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { fixture, fakeBinary } from './helpers.mjs';
import { execute } from '../src/runtime.mjs';
import { contract } from '../src/contract.mjs';
import { startClaudeCode } from '../src/claude-code.mjs';
import { startGate } from '../src/gate.mjs';
import { claudeCodeDialect } from '../integrations/claude-code-dialect.mjs';
import { successorContract, remaining } from '../src/quota-controller.mjs';
import { recover, verifyRecovered } from '../src/recovery.mjs';
import { worker, waitFor } from './recovery-helpers.mjs';
import { executeCoordinated } from '../src/coordination.mjs';
import { coordinationFixture, testExecutor } from './coordination-helpers.mjs';

// Escalado de modelo dentro del run con el Claude Code falso: un proceso por ronda, guion por ronda y captura de argv/prompt.
const HAIKU = { model: 'claude-code/haiku', variant: 'medium', tier: 1 };
const SONNET = { model: 'claude-code/sonnet', variant: 'high', tier: 2 };
const OPUS = { model: 'claude-code/opus', variant: 'high', tier: 3 };
const escalation = (extra = {}) => ({ ladder: [HAIKU, SONNET], maxSteps: 1, roundsPerStep: 1, on: ['checks_exhausted', 'judge_rejected'], carry: 'patch', ...extra });
const turn = id => ({ type: 'turn', message: { id, model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } });
const edit = (from, to) => ({ type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: from, new_string: to } });
const partial = edit('a - b', 'a * b'); // cambio atribuible que sigue sin pasar el check
const finish = edit('a * b', 'a + b');
const fix = edit('a - b', 'a + b');
const verdicts = status => args => ({ verdicts: args.items.map(({ id }) => ({ id, status, evidence: 'sum.mjs:1' })), summary: status });
const argModel = capture => { const a = capture.argv; return [a[a.indexOf('--model') + 1], a.includes('--effort') ? a[a.indexOf('--effort') + 1] : null]; };
// La carpeta del plugin y el id de sesión (`--session-id`/`--resume`) cambian en cada corrida.
const normalized = capture => capture.argv.map((arg, i) => capture.argv[i - 1] === '--plugin-dir' ? '<plugin>' : ['--session-id', '--resume'].includes(capture.argv[i - 1]) ? '<session>' : arg);

async function run(t, { spec = {}, rounds, judge, budget = {}, prepare, options = {} } = {}) {
  const f = await fixture(t);
  await prepare?.(f);
  const task = f.store.create({ ...f.spec, model: HAIKU.model, variant: HAIKU.variant, escalation: escalation(), ...spec, budget: { ...f.spec.budget, maxTurns: 8, ...budget } });
  const scripted = (typeof rounds === 'function' ? rounds(f) : rounds).map((round, i) => ({ capture: path.join(f.home, `capture-${i}.json`),
    ...(Array.isArray(round) ? { steps: [turn(`msg_${i}`), ...round] } : { steps: [turn(`msg_${i}`)], ...round }) }));
  const calls = [];
  const result = await execute(f.store, task.id, { knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'), binary: fakeBinary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ counter: path.join(f.home, 'counter'), rounds: scripted, result: { result: 'Listo' } }) },
    ...(judge ? { judge: async args => { calls.push(args); return judge(args, calls.length); } } : {}), ...options });
  const captures = [];
  for (const round of scripted) captures.push(await readFile(round.capture, 'utf8').then(JSON.parse, () => null));
  const events = f.store.events(task.id);
  return { f, task, result, run: result.latestRun ? f.store.run(result.latestRun) : null, calls, captures, events,
    of: type => events.filter(event => event.type === type).map(event => event.data) };
}

test('checks agotados escalan y pasan en el peldaño superior con modelo y esfuerzo nuevos en el argv', async t => {
  const r = await run(t, { rounds: [[partial], [finish]] });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(argModel(r.captures[0]), ['haiku', 'medium']);
  assert.deepEqual(argModel(r.captures[1]), ['sonnet', 'high']);
  assert.deepEqual(r.of('model.escalated'), [{ from: { model: HAIKU.model, variant: 'medium', rung: 0 }, to: { model: SONNET.model, variant: 'high', rung: 1 },
    trigger: 'checks_exhausted', round: 0, tokensSoFar: 5 }]);
  assert.deepEqual(r.of('model.escalation_denied'), []);
  assert.deepEqual(r.run.models, [{ round: 0, rung: 0, model: HAIKU.model, variant: 'medium', tokens: 5 }, { round: 1, rung: 1, model: SONNET.model, variant: 'high', tokens: 5 }]);
  assert.deepEqual([r.run.repairs, r.run.escalations, r.run.rung, r.run.finalModel, r.run.finalVariant], [0, 1, 1, SONNET.model, 'high']);
  assert.deepEqual([r.run.requestedModel, r.run.requestedVariant], [HAIKU.model, 'medium'], 'requested* conserva el modelo inicial');
  assert.equal(r.run.tokensSpent, 10, 'un solo contador de tokens para todo el run');
  // carry patch: el peldaño superior recibe el parche en el workspace y los diagnósticos en el prompt.
  assert.match(r.captures[1].prompt, /Phantom escaló el ejecutor a claude-code\/sonnet \(high\)/);
  assert.match(r.captures[1].prompt, /La verificación falló/);
  // Un run, un lease: el escalado no abre otro intento.
  assert.equal(r.events.filter(e => e.type === 'run.started').length, 1);
  assert.equal(new Set(r.events.map(e => e.run_id).filter(Boolean)).size, 1);
  assert.match(await readFile(path.join(r.f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
});

test('cada ronda posterior a la 0 deja su prompt como artefacto, con los diagnósticos de la verificación fallida', async t => {
  const r = await run(t, { rounds: [[partial], [finish]] });
  assert.equal(r.result.status, 'completed', r.result.reason);
  const dir = r.run.artifacts;
  assert.equal(r.captures[0].prompt, await readFile(path.join(dir, 'prompt.txt'), 'utf8'), 'prompt.txt sigue siendo el de la ronda 0');
  const escalated = await readFile(path.join(dir, 'prompt-1.txt'), 'utf8');
  assert.ok(r.captures[1].prompt.includes(escalated), 'lo guardado es lo enviado al modelo del peldaño superior');
  assert.match(escalated, /Phantom escaló el ejecutor a claude-code\/sonnet \(high\)/);
  assert.match(escalated, /La verificación falló/);
  assert.match(escalated, /"diagnostics":\[\{"name":/);
  assert.equal((await stat(path.join(dir, 'prompt-1.txt'))).mode & 0o777, 0o600);
  await assert.rejects(stat(path.join(dir, 'prompt-0.txt')), { code: 'ENOENT' });
});

test('sin cambio atribuible y checks fallando escala (checks_exhausted)', async t => {
  const r = await run(t, { rounds: [[], [fix]] });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.of('model.escalated').map(e => [e.trigger, e.round]), [['checks_exhausted', 0]]);
});

test('judge rechazado escala y el judge se eleva al tier del peldaño con variante no inferior a la declarada', async t => {
  const r = await run(t, { spec: { judge: { requirements: ['Suma ambos números'], model: HAIKU.model, variant: 'low' } },
    rounds: [[fix], []], judge: (args, n) => verdicts(n === 1 ? 'unmet' : 'met')(args) });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.of('model.escalated').map(e => [e.trigger, e.round, e.to.model]), [['judge_rejected', 0, SONNET.model]]);
  assert.deepEqual(r.calls.map(call => [call.model, call.spec.judge.model ?? null, call.spec.judge.variant]), [[HAIKU.model, HAIKU.model, 'low'], [SONNET.model, SONNET.model, 'high']]);
  assert.deepEqual(r.of('judge.verdict').map(e => [e.passed, e.model]), [[false, HAIKU.model], [true, SONNET.model]]);
  assert.ok(r.of('judge.verdict').every(e => Object.hasOwn(e, 'variant')));
  assert.deepEqual(r.of('judge.started').map(e => e.elevatedFrom?.model ?? null), [null, HAIKU.model]);
  assert.match(r.captures[1].prompt, /Phantom escaló el ejecutor[\s\S]*El judge no acreditó/);
  // El veredicto vigente es del snapshot final: store.finish lo exige.
  assert.equal(r.run.judge.snapshot, r.run.result.snapshot);
  assert.equal(r.run.judge.model, SONNET.model);
  const judged = JSON.parse(await readFile(r.run.judge.file, 'utf8'));
  assert.equal(judged.variant, null, 'judge.json registra la variante que el judge devolvió, no la heredada');
});

test('el judge heredado del ejecutor se eleva al peldaño alcanzado', async t => {
  const r = await run(t, { spec: { judge: { requirements: ['Suma ambos números'] } }, rounds: [[partial], [finish]], judge: verdicts('met') });
  assert.equal(r.result.status, 'completed', r.result.reason);
  assert.deepEqual(r.calls.map(call => call.model), [SONNET.model]);
  assert.equal(r.calls[0].spec.judge.variant, undefined, 'sin variante declarada, Claude Code no recibe ninguna');
});

for (const [name, options, reason] of [
  ['cambio fuera del alcance', { rounds: f => [{ copyMod: path.join(f.root, 'extra.mjs') }, [finish]] }, /Cambio fuera del mandato/],
  ['error de proveedor', { rounds: [{ result: { is_error: true, subtype: 'error_during_execution', result: 'boom' } }, [fix]] }, /claude_code_error/],
  ['judge_failed', { spec: { judge: { requirements: ['Suma ambos números'] } }, rounds: [[fix], []], judge: () => { throw new Error('sin red'); } }, /judge_failed: sin red/],
  ['judge_invalid_verdict', { spec: { judge: { requirements: ['Suma ambos números'] } }, rounds: [[fix], []], judge: () => { throw new Error('judge_invalid_verdict: x'); } }, /judge_invalid_verdict/],
  ['checks que modifican el artefacto', { prepare: async f => {
    await writeFile(path.join(f.root, 'trace-check.mjs'), "import assert from 'node:assert/strict'; import { readFileSync, writeFileSync } from 'node:fs';\nif (readFileSync('sum.mjs', 'utf8').includes('*')) writeFileSync('trace.txt', String(Math.random()));\nconst { sum } = await import('./sum.mjs'); assert.equal(sum(2, 3), 5);\n");
  }, spec: { checks: [{ name: 'Suma con traza', argv: [process.execPath, 'trace-check.mjs'], protect: ['trace-check.mjs'] }] }, rounds: [[partial], [finish]] }, /Los checks modificaron el artefacto/],
  ['sin cambio con checks ya en verde', { prepare: f => writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n'), rounds: [[], []] }, /los checks ya pasan/],
]) {
  test(`no escala: ${name}`, async t => {
    const r = await run(t, options);
    assert.equal(r.result.status, 'blocked');
    assert.match(r.result.reason, reason);
    assert.deepEqual(r.of('model.escalated'), []);
    assert.deepEqual(r.of('model.escalation_denied'), [], 'no es un disparador: no deja constancia de escalado');
    assert.equal(r.captures[1], null, 'no hay ronda en el peldaño superior');
  });
}

for (const [field, budget, reason] of [['turnos', { maxTurns: 1 }, /Presupuesto de turnos agotado/], ['tokens', { maxTokens: 5 }, /Presupuesto de tokens agotado/]]) {
  test(`el escalado no amplía el presupuesto (${field}): se bloquea por presupuesto`, async t => {
    const r = await run(t, { rounds: [[partial], [finish]], budget });
    assert.equal(r.result.status, 'blocked');
    assert.match(r.result.reason, reason);
    assert.deepEqual(r.of('model.escalation_denied').map(e => [e.trigger, e.reason, e.round, e.rung]), [['checks_exhausted', 'budget', 0, 0]]);
    assert.deepEqual(r.of('model.escalated'), []);
    assert.equal(r.captures[1], null);
    assert.deepEqual(r.f.store.task(r.task.id).contract.budget, { ...r.f.spec.budget, maxTurns: 8, ...budget });
  });
}

test('maxSteps limita las subidas aunque quede escalera', async t => {
  const r = await run(t, { spec: { escalation: escalation({ ladder: [HAIKU, SONNET, OPUS], maxSteps: 1 }) }, rounds: [[partial], [], [finish]] });
  assert.equal(r.result.status, 'blocked');
  assert.match(r.result.reason, /margen de reparación agotado/);
  assert.equal(r.of('model.escalated').length, 1);
  assert.deepEqual(r.of('model.escalation_denied').map(e => [e.reason, e.round, e.rung, e.model]), [['no_rung', 1, 1, SONNET.model]]);
  assert.equal(r.captures[2], null);
  assert.deepEqual(r.run.models.map(m => m.rung), [0, 1]);
});

test('dos subidas llegan al último peldaño y roundsPerStep da rondas de reparación dentro del peldaño', async t => {
  const two = await run(t, { spec: { escalation: escalation({ ladder: [HAIKU, SONNET, OPUS], maxSteps: 2 }) }, rounds: [[partial], [], [finish]] });
  assert.equal(two.result.status, 'completed', two.result.reason);
  assert.deepEqual(two.run.models.map(m => [m.rung, m.model]), [[0, HAIKU.model], [1, SONNET.model], [2, OPUS.model]]);
  assert.deepEqual([two.run.escalations, two.run.repairs], [2, 0]);
  const step = await run(t, { spec: { escalation: escalation({ roundsPerStep: 2 }) }, rounds: [[partial], [], [finish]] });
  assert.equal(step.result.status, 'completed', step.result.reason);
  assert.deepEqual(step.run.models.map(m => m.rung), [0, 1, 1]);
  assert.deepEqual([step.run.escalations, step.run.repairs], [1, 1]);
  assert.match(step.captures[1].prompt, /Intento de reparación 1\/2/);
  assert.match(step.captures[2].prompt, /Intento de reparación 2\/2/);
  assert.deepEqual(argModel(step.captures[2]), ['sonnet', 'high']);
});

test('un disparador fuera de escalation.on no escala y deja not_escalable', async t => {
  const r = await run(t, { spec: { escalation: escalation({ on: ['judge_rejected'] }) }, rounds: [[partial], [finish]] });
  assert.equal(r.result.status, 'blocked');
  assert.match(r.result.reason, /margen de reparación agotado/);
  assert.deepEqual(r.of('model.escalation_denied').map(e => [e.trigger, e.reason]), [['checks_exhausted', 'not_escalable']]);
});

test('sin escalation el run es el de siempre: mismo argv, sin eventos de escalado y bloqueo al agotar reparaciones', async t => {
  const plain = await run(t, { spec: { escalation: undefined }, rounds: [[partial], [finish]] });
  const laddered = await run(t, { rounds: [[partial], [finish]] });
  assert.equal(plain.result.status, 'blocked');
  assert.match(plain.result.reason, /^Verificación fallida; margen de reparación agotado/);
  assert.equal(plain.captures[1], null);
  assert.deepEqual(plain.events.filter(e => e.type.startsWith('model.escala')), []);
  assert.deepEqual(normalized(plain.captures[0]), normalized(laddered.captures[0]), 'la primera ronda con escalera usa el mismo argv');
  assert.deepEqual(argModel(plain.captures[0]), ['haiku', 'medium']);
  assert.deepEqual(plain.run.models, [{ round: 0, rung: 0, model: HAIKU.model, variant: 'medium', tokens: 5 }]);
  assert.deepEqual([plain.run.escalations, plain.run.repairs, plain.run.rung], [0, 0, 0]);
  // Mismo recorrido de eventos que el run escalado hasta el fallo de la primera ronda.
  const until = events => events.slice(0, events.findIndex(e => e.type === 'verification.recorded') + 1).map(e => e.type);
  assert.deepEqual(until(plain.events), until(laddered.events));
});

test('carry reset se rechaza al iniciar con un error claro', async t => {
  const r = await run(t, { spec: { escalation: escalation({ carry: 'reset' }) }, rounds: [[partial]] });
  assert.equal(r.result.status, 'blocked');
  assert.match(r.result.reason, /escalation_carry_unsupported/);
  assert.equal(r.captures[0], null, 'no se lanzó el motor');
});

test('Claude Code toma modelo y esfuerzo de cada mensaje y conserva el del arranque sin modelo', async t => {
  const f = await fixture(t), capture = path.join(f.home, 'capture.json');
  const gate = await startGate({ root: f.root, dialect: claudeCodeDialect, spec: { lane: 'direct', scope: ['sum.mjs'], budget: { maxTurns: 8, maxTools: 10 } } });
  const engine = await startClaudeCode({ root: f.root, gate, lane: 'direct', model: 'haiku', binary: fakeBinary,
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ capture, steps: [turn('m')], result: { result: 'ok' } }) } });
  t.after(async () => { await engine.stop(); await gate.close(); });
  const session = await engine.request('POST', '/session'); gate.bind(session.id);
  const send = body => engine.request('POST', `/session/${session.id}/message`, { parts: [{ type: 'text', text: 'x' }], ...body }, AbortSignal.timeout(10000));
  await send({});
  assert.deepEqual(argModel(JSON.parse(await readFile(capture, 'utf8'))), ['haiku', null]);
  await send({ model: { providerID: 'claude-code', modelID: 'opus' }, variant: 'max' });
  assert.deepEqual(argModel(JSON.parse(await readFile(capture, 'utf8'))), ['opus', 'max']);
  await assert.rejects(send({ model: { providerID: 'openai', modelID: 'gpt' } }), /otro cliente/);
});

test('cuota: el sucesor continúa en el peldaño alcanzado y remaining descuenta sus rondas', async t => {
  const f = await fixture(t);
  const ladder = [HAIKU, SONNET, OPUS];
  const source = { contract: contract({ ...f.spec, model: HAIKU.model, variant: HAIKU.variant, escalation: escalation({ ladder, maxSteps: 2 }) }),
    requestedVariant: HAIKU.variant, result: { quota: { rung: 1, escalations: 1, repairs: 0 } } };
  const next = contract(successorContract(source, { client: 'claude-code', model: SONNET.model }, f.spec.budget));
  assert.deepEqual([next.model, next.variant], [SONNET.model, 'high']);
  assert.deepEqual(next.escalation.ladder, [SONNET, OPUS]);
  assert.equal(next.escalation.maxSteps, 1);
  const rerouted = contract(successorContract(source, { client: 'claude-code', model: 'claude-code/otro' }, f.spec.budget));
  assert.equal(rerouted.escalation, undefined, 'otro modelo: la escalera deja de ser coherente y se retira');
  const plain = { contract: contract({ ...f.spec, variant: 'low' }), requestedVariant: 'low', result: { quota: { repairs: 0 } } };
  assert.deepEqual(successorContract(plain, { client: 'opencode', model: 'fixture/model' }, f.spec.budget), { ...plain.contract, model: 'fixture/model', budget: f.spec.budget, variant: 'low' });
  const attempt = quota => ({ contract: { ...source.contract, budget: { timeoutMs: 45000, maxTurns: 6, maxTools: 6, maxRepairs: 1 }, escalation: escalation({ roundsPerStep: 2 }) },
    timings: { totalMs: 10 }, startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-01-01T00:00:01.000Z', turns: 2, tools: 1, tokensSpent: 10, result: { quota } });
  assert.equal(remaining(attempt({ rung: 0, repairs: 1 })).maxRepairs, 0);
  assert.equal(remaining(attempt({ rung: 1, repairs: 0, escalations: 1 })).maxRepairs, 1);
  assert.equal(remaining(attempt({ rung: 1, repairs: 1, escalations: 1 })).maxRepairs, 0);
});

test('recuperación de un run muerto a mitad de escalado: el peldaño persiste y verify eleva el judge', { timeout: 90000 }, async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, model: HAIKU.model, variant: HAIKU.variant, escalation: escalation(), budget: { ...f.spec.budget, maxTurns: 8 },
    judge: { requirements: ['Suma ambos números'], model: HAIKU.model, variant: 'low', budget: { timeoutMs: 1000, maxTurns: 2 } } });
  const rounds = [{ steps: [turn('m0'), partial] }, { steps: [turn('m1'), finish, { type: 'wait', ms: 60000 }] }];
  const w = worker(t, { mode: 'execute', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts'),
    options: { binary: fakeBinary, knowledge: false, skills: false, env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ counter: path.join(f.home, 'counter'), rounds, result: { result: 'Listo' } }) } } });
  await w.ready;
  await waitFor(async () => {
    const latest = f.store.task(task.id).latestRun;
    return latest && f.store.run(latest).rung === 1 && (await readFile(path.join(f.root, 'sum.mjs'), 'utf8')).includes('a + b');
  }, 30000);
  w.child.kill('SIGKILL'); await w.exited;
  const dead = f.store.task(task.id).latestRun;
  assert.deepEqual([f.store.run(dead).rung, f.store.run(dead).finalModel], [1, SONNET.model]);
  const recovered = await recover(f.store, task.id);
  assert.equal(recovered.status, 'recovered');
  const report = JSON.parse(await readFile(recovered.evidence, 'utf8')).reports[0];
  assert.deepEqual([report.escalation.rung, report.escalation.escalations, report.escalation.model, report.escalation.variant], [1, 1, SONNET.model, 'high']);
  let seen;
  const verified = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), judge: { run: async input => { seen = input; return verdicts('met')(input); } } });
  assert.equal(verified.status, 'completed', verified.reason);
  assert.deepEqual([seen.model, seen.spec.judge.variant], [SONNET.model, 'high']);
  assert.equal(f.store.run(verified.latestRun).rung, 1);
});

test('coordinated: el judge del padre usa como mínimo el tier máximo alcanzado por un hijo', async t => {
  for (const escalated of [false, true]) {
    const f = await coordinationFixture(t);
    const children = f.spec.coordination.children.map(child => ({ ...child, model: HAIKU.model, variant: HAIKU.variant, escalation: escalation() }));
    const task = f.store.create({ ...f.spec, coordination: { ...f.spec.coordination, children }, judge: { requirements: ['API y cliente cumplen juntos'], model: HAIKU.model, variant: 'low' } });
    const seen = [];
    const hooks = { written: async child => { if (escalated && child.childKey === 'api') f.store.patchRun(f.store.task(child.id).latestRun, { rung: 1 }); } };
    const result = await executeCoordinated(f.store, task.id, { artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null,
      executeChild: testExecutor(f, hooks), judge: async input => { seen.push(input); return verdicts('met')(input); } });
    assert.equal(result.status, 'completed', result.reason);
    assert.deepEqual([seen[0].model, seen[0].spec.judge.variant], escalated ? [SONNET.model, 'high'] : [HAIKU.model, 'low']);
    assert.equal(f.store.events(task.id).find(e => e.type === 'judge.verdict').data.model, seen[0].model);
  }
});

test('startRung/priorEscalations (repetición dirigida): arranca en el peldaño indicado y maxSteps cuenta las subidas previas', async t => {
  const r = await run(t, { rounds: [[partial], [finish]], options: { startRung: 1, priorEscalations: 1 } });
  assert.equal(r.result.status, 'blocked');
  assert.deepEqual(argModel(r.captures[0]), ['sonnet', 'high']);
  assert.equal(r.captures[1], null, 'sin subida disponible no hay segunda ronda');
  assert.deepEqual(r.of('model.escalation_denied').map(e => [e.trigger, e.reason, e.rung]), [['checks_exhausted', 'no_rung', 1]]);
  assert.deepEqual([r.run.rung, r.run.escalations, r.run.finalModel, r.run.models[0].rung], [1, 1, SONNET.model, 1]);
  // Sin escalera las opciones no tienen efecto: el run es el de siempre.
  const plain = await run(t, { spec: { escalation: undefined }, rounds: [[fix]], options: { startRung: 1, priorEscalations: 1 } });
  assert.equal(plain.result.status, 'completed', plain.result.reason);
  assert.deepEqual(argModel(plain.captures[0]), ['haiku', 'medium']);
});
