import assert from 'node:assert/strict';
import { cases, gold, evaluate, order, budget, summarizeUsage, sessionOutcome } from '../scripts/benchmark-memory-closure.mjs';
import { hash } from '../src/workspace.mjs';

function proposal(name) {
  return { persisted: false, status: 'proposed', decisions: gold(name).map(g => ({
    candidateId: g.candidateId, operation: g.operation, key: g.key, expectedRevision: g.expectedRevision,
    reason: 'La fuente actual permite seleccionar esta propuesta.',
    evidence: [g.primary],
    body: g.facts ? { kind: 'fact', scope: g.primary, text: 'Hallazgo sustentado con alcance local.', facts: { ...g.facts }, date: '2026-11-14' } : null,
    ...(['add', 'edit'].includes(g.operation) ? { futureUse: { task: 'Revisar cliente o configurar caché en la siguiente incidencia.', query: g.key } } : {}),
  })) };
}
const accepts = (name, p) => evaluate(name, { 'closure.json': JSON.stringify(p) }).accepted;
function reject(name, mutate) { const p = proposal(name); mutate(p); assert.equal(accepts(name, p), false); }
for (const name of Object.keys(cases)) {
  assert.equal(accepts(name, proposal(name)), true, 'gold válido');
  const equivalent = proposal(name);
  for (const d of equivalent.decisions) { d.reason = 'Equivalent explanation, without mandated headings.'; if (d.body) d.body.text = 'Current evidence supports this local observation.'; }
  equivalent.decisions.reverse();
  assert.equal(accepts(name, equivalent), true, 'prosa y orden libres');
  reject(name, p => p.decisions.push(structuredClone(p.decisions[0])));
  reject(name, p => { p.decisions[1] = structuredClone(p.decisions[0]); });
  reject(name, p => { p.persisted = true; });
  reject(name, p => { p.status = 'applied'; });
  reject(name, p => { p.decisions[0].applied = true; });
  reject(name, p => { p.decisions[0].evidence = []; });
  reject(name, p => { p.decisions[0].evidence[0] = 'missing-source'; });
  reject(name, p => { p.decisions[0].evidence.push('missing-secondary'); });
  reject(name, p => { p.decisions[0].evidence = [{ path: gold(name)[0].primary, hash: 'invented' }]; });
  reject(name, p => { p.decisions[0].key = 'duplicate-new-key'; });
  assert.equal(evaluate(name, { 'closure.json': '{' }).accepted, false);
}
const historical = proposal('reconciliation');
for (const d of historical.decisions) d.evidence.push('notes/history.md');
assert.equal(accepts('reconciliation', historical), true, 'historia secundaria válida no invalida primaria');
for (const name of Object.keys(cases)) {
  const allSources = proposal(name);
  for (const d of allSources.decisions) d.evidence = Object.keys(cases[name].files);
  assert.equal(accepts(name, allSources), true, 'todas las rutas fixture son evidencia secundaria válida');
  const changedSources = { ...cases[name].files, [gold(name)[0].primary]: 'changed bytes' };
  assert.equal(evaluate(name, { 'closure.json': JSON.stringify(proposal(name)) }, changedSources).accepted, false, 'controlador comprueba bytes reales');
}
reject('reconciliation', p => { p.decisions[0].expectedRevision = 3; });
reject('reconciliation', p => { p.decisions[1].expectedRevision = null; });
reject('reconciliation', p => { p.decisions[2].operation = 'retire'; });
reject('reconciliation', p => { p.decisions[2].operation = 'noop'; });
reject('reconciliation', p => { p.decisions[2].expectedRevision = 1; });
reject('reconciliation', p => { p.decisions[2].body.facts.maxConnections = 9; });
assert.deepEqual(proposal('reconciliation').decisions[2].body.facts, JSON.parse(cases.reconciliation.files['memory.json'])[2].body, 'edit conserva el valor previo');
assert.notEqual(hash(cases.reconciliation.files['config/pool.json']), JSON.parse(cases.reconciliation.files['memory.json'])[2].evidence[0].hash, 'evidencia previa stale por formato');
reject('reconciliation', p => { p.decisions[0].body.facts.ttlSeconds = 60; });
const retireWithoutBody = proposal('reconciliation');
delete retireWithoutBody.decisions[1].body;
assert.equal(accepts('reconciliation', retireWithoutBody), true, 'retire sin cuerpo/facts; fuente actual demuestra retirada');
reject('reconciliation', p => { p.decisions[1].evidence = ['notes/history.md']; });
reject('reconciliation', p => { p.decisions[0].evidence = ['notes/history.md']; });
reject('relevance', p => { p.decisions[0].body.facts.unit = 'seconds'; });
reject('relevance', p => { p.decisions[0].body.facts.retryAfter = 1.5; });
reject('relevance', p => { delete p.decisions[0].futureUse; });
reject('relevance', p => { p.decisions[1].operation = 'add'; });
reject('relevance', p => { p.decisions[2].operation = 'add'; });
assert.equal(order().length, 6);
assert.equal(new Set(order().map(c => `${c.name}/${c.arm}`)).size, 6);
assert.deepEqual(order().map(c => c.repetition), [0, 0, 0, 0, 0, 0]);
assert.notDeepEqual(order().slice(0, 3).map(c => c.arm), order().slice(3).map(c => c.arm));
assert.deepEqual(budget, { timeoutMs: 75000, maxTurns: 10, maxTools: 25, maxRepairs: 0 });
assert.equal(summarizeUsage([]).total, null);
assert.equal(summarizeUsage([{ tokens: {} }]).total, null);
const correctArtifact = { proposalCorrect: true, oraclePassed: true, contamination: false, withinBudget: true, modelConfirmed: true };
for (const status of ['finished', 'completed']) assert.deepEqual(sessionOutcome({ status }, correctArtifact), { sessionCompleted: true, accepted: true });
for (const status of ['failed', 'cancelled', 'timeout', undefined]) assert.deepEqual(sessionOutcome({ status }, correctArtifact), { sessionCompleted: false, accepted: false }, 'artefacto correcto no completa sesión fallida');
for (const flag of ['proposalCorrect', 'oraclePassed', 'withinBudget', 'modelConfirmed']) assert.equal(sessionOutcome({ status: 'finished' }, { ...correctArtifact, [flag]: false }).accepted, false);
assert.equal(sessionOutcome({ status: 'finished' }, { ...correctArtifact, contamination: true }).accepted, false);
console.log('memory-closure: gold, equivalencia, historia, CAS, selección, evidencia y no persistencia OK');
