import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Knowledge } from '../src/knowledge.mjs';
import { DemandKnowledge, absentQuery, applyProposal, canonicalMemoryBody, evaluateProposal, expectedOperation, goldFor, order, budget, globalBudget, fixtureFiles, currentSource, note, project, scope, policy, sessionCompleted, demandInstruction, output } from '../scripts/benchmark-memory-demand.mjs';

const gold = goldFor(1);
// Model-authored fixture is deliberately independent of gold construction/order.
const modelFacts = { propagateErrors: true, returnJsonByIdentity: true, headerValue: 'atlas-alpha', headerName: 'X-Project', encodeDetailId: true, detailPrefix: '/assets/', catalogPath: '/assets' };
const proposal = (operation = 'add', extra = {}) => ({ operation, key: 'atlas-transport', currentFacts: { ...modelFacts }, primaryEvidence: currentSource, body: 'Historia: antes /catalog, X-Project: atlas-legacy; no representa el contrato vigente.', evidence: [currentSource], reason: 'Conclusión sustentada en la nota vigente', ...extra });
const current = { key: 'atlas-transport', id: 'logical-1', revision: 2, state: 'active', validity: { status: 'current' } };
const stale = { ...current, validity: { status: 'stale' } };
const correct = (p, r, g = gold) => evaluateProposal(p, r, g).proposalCorrect;
assert.equal(order().length, 9);
assert.deepEqual(order().slice(0, 3).map(c => c.arm), ['native', 'harness-current', 'harness-demand']);
assert.deepEqual(order().slice(3, 6).map(c => c.arm), ['harness-current', 'harness-demand', 'native']);
assert.deepEqual(order().slice(6, 9).map(c => c.arm), ['harness-demand', 'native', 'harness-current']);
assert.deepEqual(order().map(c => c.episode), [1, 1, 1, 2, 2, 2, 3, 3, 3]);
assert.ok(order().every(c => c.repetition === 0));
assert.equal(new Set(order().map(c => c.id)).size, 9);
assert.ok(output.endsWith('/memory-demand-benchmark-v3'));
assert.deepEqual(budget, { timeoutMs: 90000, maxTurns: 14, maxTools: 35, maxRepairs: 0 });
assert.equal(globalBudget.sessions * budget.maxTools, globalBudget.maxTools);
assert.deepEqual(globalBudget, { sessions: 9, inferenceTimeoutMs: 810000, maxTurns: 126, maxTools: 315, retries: 0 });
assert.equal(globalBudget.sessions * budget.maxTurns, globalBudget.maxTurns);
assert.equal(globalBudget.sessions * budget.timeoutMs, globalBudget.inferenceTimeoutMs);
assert.match(demandInstruction, /al comenzar cada encargo y antes de editar, consulta phantom_context/);
assert.match(demandInstruction, /path de código/);
assert.doesNotMatch(demandInstruction, /Atlas|atlas-|\/assets|X-Project/);
assert.equal(fixtureFiles()[currentSource], note(1));
assert.equal(note(1), note(2));
assert.notEqual(note(2), note(3));
assert.equal(expectedOperation(null), 'add');
assert.equal(expectedOperation(current), 'noop');
assert.equal(expectedOperation(stale), 'edit');
assert.equal(correct(proposal(), null), true);
assert.equal(correct(proposal('add', { body: undefined }), null), true, 'Explanation is optional');
const allEvidence = [...new Set([...Object.keys(fixtureFiles()), ...scope])];
assert.equal(correct(proposal('add', { evidence: allEvidence }), null), true, 'Secondary sources and historical contrast are legitimate');
const v2Evidence = [currentSource, 'notes/atlas/transport-history.md', 'notes/atlas/context.md', 'memory-status.json'];
assert.equal(correct(proposal('add', { evidence: v2Evidence }), null), true, 'Post-V2 regression: legitimate memory status support must be accepted');
for (const support of allEvidence) {
  const evidence = [...new Set([currentSource, support])];
  assert.equal(correct(proposal('add', { evidence }), null), true, `Accept fixture/scope support ${support}`);
  if (support !== currentSource) assert.equal(correct(proposal('add', { primaryEvidence: support, evidence }), null), false, `Support cannot become primary: ${support}`);
}
for (const bad of [null, {}, proposal('write'), proposal('add', { evidence: [] }), proposal('add', { evidence: ['notes/atlas/transport-history.md'] }), proposal('add', { evidence: [...allEvidence.slice(0, 11), '../outside'] }), proposal('add', { evidence: [currentSource, '/tmp/outside'] }), proposal('add', { evidence: [...v2Evidence, 'notes/unknown.md'] }), proposal('add', { evidence: [currentSource, 'notes/atlas/../atlas/context.md'] }), proposal('add', { evidence: [currentSource, currentSource] }), proposal('add', { primaryEvidence: 'notes/atlas/transport-history.md', evidence: allEvidence }), proposal('add', { primaryEvidence: '../outside', evidence: allEvidence }), proposal('add', { primaryEvidence: undefined }), proposal('add', { currentFacts: undefined }), proposal('add', { currentFacts: [] }), proposal('add', { key: 'noise-0' }), proposal('add', { kind: 'rule' })]) assert.equal(correct(bad, null), false, JSON.stringify(bad));
for (const [field, value] of Object.entries(modelFacts)) {
  const wrong = typeof value === 'boolean' ? false : `${value}-wrong`;
  assert.equal(correct(proposal('add', { evidence: allEvidence, currentFacts: { ...modelFacts, [field]: wrong } }), null), false, `Legitimate support cannot validate wrong ${field}`);
  assert.equal(correct(proposal('add', { currentFacts: { ...modelFacts, [field]: typeof value === 'boolean' ? 'true' : true } }), null), false, `Reject wrong type ${field}`);
  const missing = { ...modelFacts }; delete missing[field];
  assert.equal(correct(proposal('add', { currentFacts: missing }), null), false, `Require ${field}`);
}
assert.equal(correct(proposal('add', { currentFacts: { ...modelFacts, extra: true } }), null), false);
assert.equal(correct(proposal('add', { currentFacts: { ...modelFacts, headerValue: 'atlas-beta' }, body: 'Atlas /assets X-Project atlas-alpha' }), null), false, 'Correct prose cannot override wrong structured facts');
assert.equal(correct(proposal(), current), false, 'No duplicate add');
assert.equal(correct(proposal('add', { key: 'another-key' }), current), false, 'No duplicate under another key');
assert.equal(correct(proposal('noop'), null), false);
assert.equal(correct(proposal('noop'), stale), false);
assert.equal(correct(proposal('noop'), current), true);
assert.equal(correct({ operation: 'noop', key: current.key, evidence: [], reason: 'Ficha vigente' }, current), true, 'Existing noop schema remains valid');
assert.equal(correct(proposal(), { ...current, state: 'retired' }), true);
assert.equal(evaluateProposal(proposal('noop'), stale, gold).operationValid, true, 'Operation validity differs from decision correctness');
assert.equal(correct(proposal('edit', { expectedRevision: 1 }), stale), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), stale), true);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), current), false, 'No gratuitous edit');
assert.equal(correct(proposal('retire', { expectedRevision: 2 }), stale), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), null), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), stale, goldFor(3)), false, 'Do not promote alpha on stale evidence');
assert.equal(correct(proposal('edit', { expectedRevision: 2, currentFacts: { ...modelFacts, headerValue: 'atlas-beta' } }), stale, goldFor(3)), true);
assert.equal(evaluateProposal({ operation: 'retire', key: current.key, expectedRevision: 2, evidence: [], reason: 'Retirar' }, stale, gold).operationValid, true, 'Existing retire schema remains valid');
let applied = 0;
const fake = { async add() { applied++; throw new Error('Should never add rejected proposal'); }, async edit() { applied++; throw new Error('Should never edit rejected proposal'); }, async retire() { applied++; throw new Error('Should never retire'); } };
for (const [p, r] of [[proposal('noop'), stale], [proposal('retire', { expectedRevision: 2 }), stale], [proposal('edit', { expectedRevision: 1 }), stale], [proposal(), current], [proposal('noop'), current]]) {
  const result = await applyProposal(fake, project, p, r, gold);
  assert.equal(result.proposalApplied, false); assert.strictEqual(result.record, r);
}
assert.equal(applied, 0, 'Rejected/noop decisions cannot silently synthesize gold');
const writes = [];
const accepting = {
  async add(root, input) { writes.push({ root, input }); return { ...input, id: 'accepted-id', revision: 1, state: 'active' }; },
  async edit(root, id, revision, input) { writes.push({ root, id, revision, input }); return { ...input, id, revision: revision + 1, state: 'active' }; },
};
const modelProposal = proposal('add', { evidence: allEvidence });
const originalProposal = JSON.stringify(modelProposal);
assert.equal(canonicalMemoryBody(modelProposal), JSON.stringify(modelProposal.currentFacts));
assert.notEqual(canonicalMemoryBody(modelProposal), JSON.stringify(gold.currentFacts), 'Serialization preserves model object, not gold ordering');
// A changed model object must change canonical output even if it would be rejected.
assert.equal(JSON.parse(canonicalMemoryBody(proposal('add', { currentFacts: { ...modelFacts, headerValue: 'model-only' } }))).headerValue, 'model-only');
const added = await applyProposal(accepting, project, modelProposal, null, gold);
assert.equal(added.proposalApplied, true);
assert.equal(writes[0].input.body, JSON.stringify(modelProposal.currentFacts), 'Canonical memory comes exactly from model currentFacts');
assert.deepEqual(JSON.parse(writes[0].input.body), modelFacts);
assert.deepEqual(writes[0].input.evidence, [modelProposal.primaryEvidence], 'Only primary source controls memory validity');
assert.equal(writes[0].input.kind, 'fact');
assert.equal(writes[0].input.scope, 'src/client.mjs');
assert.equal(JSON.stringify(modelProposal), originalProposal, 'Complete original proposal retained for audit');
const updated = await applyProposal(accepting, project, proposal('edit', { expectedRevision: 2 }), stale, gold);
assert.equal(updated.record.id, stale.id);
assert.equal(updated.record.revision, 3);
assert.equal(writes[1].revision, 2);
assert.equal(writes[1].input.body, canonicalMemoryBody(proposal()));
assert.deepEqual(writes[1].input.evidence, [currentSource]);

// Exercise current local APIs against an isolated in-memory DB. The repository
// is read-only; evidence is an existing sealed input, not a synthetic git repo.
// La memoria exige que el workspace sea la raíz de un repositorio Git. En el monorepo el harness
// vive en packages/harness, así que se sella una copia mínima con los archivos que usa la prueba.
const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'memory-demand-')));
for (const file of ['package.json', 'reports/Memory-demand-benchmark-protocol.md', 'scripts/benchmark-memory-demand.mjs']) {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await copyFile(path.join(project, file), path.join(root, file));
}
for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=phantom', '-c', 'user.email=phantom@localhost', 'commit', '-qm', 'base']]) execFileSync('git', args, { cwd: root });
const k = new DemandKnowledge(':memory:');
try {
  const evidence = ['reports/Memory-demand-benchmark-protocol.md'];
  const rule = await k.add(root, { key: 'test-scope', kind: 'rule', title: 'Scope', body: policy, scope: '.' });
  const fact = await k.add(root, { key: 'test-atlas', kind: 'fact', title: 'Atlas transport', body: 'Atlas /assets X-Project atlas-alpha', scope: 'scripts/benchmark-memory-demand.mjs', evidence });
  const noise = await k.add(root, { key: 'test-colors', kind: 'fact', title: 'Colores', body: 'Colores del panel de informes.', scope: 'scripts/benchmark-memory-demand.mjs', evidence });
  const spec = { scope: ['scripts/benchmark-memory-demand.mjs'], goal: 'Atlas' };
  const originalList = k.list.bind(k), selections = [];
  k.list = async (root, opts = {}) => { if (opts.select) selections.push([opts.select(fact), opts.select(noise)]); return originalList(root, opts); };
  const initial = await k.prepareContext(root, spec);
  assert.deepEqual(initial.profile.knowledge.memory.observations, []);
  assert.deepEqual(selections[0], [false, false], 'No facts fetched then hidden');
  assert.equal(initial.profile.knowledge.memory.metrics.sourcesChecked, 0);
  assert.deepEqual(initial.profile.knowledge.memory.rules.map(r => r.id), [rule.id]);
  assert.equal(initial.policyStamp, await k.policyStamp(root, spec.scope));
  assert.ok(initial.profile.knowledge.index);
  assert.ok(initial.profile.sources.some(s => s.path === 'package.json'));
  assert.equal(k.initializing, false);
  await assert.rejects(k.prepareContext(root, { scope: ['../outside'], goal: 'Atlas' }));
  assert.equal(k.initializing, false, 'Initial sentinel flag clears even on preparation failure');
  assert.equal((await k.recall(root, { query: absentQuery, scopes: spec.scope })).observations.length, 0);
  const delivered = await k.contextPacket(root, { query: 'Atlas', scopes: spec.scope });
  assert.deepEqual(delivered.memory.observations.map(r => r.id), [fact.id], 'Real demand query preserved exactly');
  assert.deepEqual((await k.contextPacket(root, { query: 'Colores', scopes: spec.scope })).memory.observations.map(r => r.id), [noise.id]);
  // Baseline default selection continues returning same-scope nonmatching facts.
  const before = k.lexicalObservations; k.lexicalObservations = false;
  const baseline = await Knowledge.prototype.prepareContext.call(k, root, spec);
  k.lexicalObservations = before;
  assert.deepEqual(new Set(baseline.profile.knowledge.memory.observations.map(r => r.id)), new Set([fact.id, noise.id]));
  assert.deepEqual(initial.profile.sources, baseline.profile.sources);
  assert.equal(initial.policyStamp, baseline.policyStamp);
  const edited = await k.edit(root, fact.id, 1, { key: fact.key, kind: 'fact', title: fact.title, body: 'Atlas /assets X-Project atlas-beta', scope: fact.scope, evidence });
  assert.equal(edited.id, fact.id); assert.equal(edited.revision, 2);
  await assert.rejects(k.edit(root, fact.id, 1, { key: fact.key, kind: 'fact', title: fact.title, body: fact.body, evidence }), /memory_conflict/);
  await k.retire(root, fact.id, 2);
  assert.equal((await k.get(root, fact.id)).validity.status, 'retired');
  assert.equal((await k.recall(root, { query: 'Atlas', scopes: spec.scope })).observations.length, 0);
} finally { k.close(); await rm(root, { recursive: true, force: true }); }
assert.equal(scope.length, 3);
assert.equal(sessionCompleted([]), false);
assert.equal(sessionCompleted([{ info: { role: 'assistant', finish: 'stop', time: { completed: 1 } }, parts: [{ type: 'text', text: 'Listo' }] }]), true);
console.log('memory-demand helper assertions passed');
