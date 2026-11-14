import assert from 'node:assert/strict';
import { Knowledge } from '../src/knowledge.mjs';
import { DemandKnowledge, absentQuery, applyProposal, evaluateProposal, expectedOperation, goldFor, order, budget, globalBudget, fixtureFiles, currentSource, note, project, scope, policy, sessionCompleted } from '../scripts/benchmark-memory-demand.mjs';

const gold = goldFor(1);
const proposal = (operation = 'add', extra = {}) => ({ operation, key: 'atlas-transport', body: 'Atlas solicita /assets con la cabecera X-Project: atlas-alpha; devuelve el JSON por identidad.', evidence: [currentSource], reason: 'Conclusión sustentada en la nota vigente', ...extra });
const current = { key: 'atlas-transport', id: 'logical-1', revision: 2, state: 'active', validity: { status: 'current' } };
const stale = { ...current, validity: { status: 'stale' } };
const correct = (p, r, g = gold) => evaluateProposal(p, r, g).proposalCorrect;
assert.equal(order().length, 18);
assert.deepEqual(order().slice(0, 3).map(c => c.arm), ['native', 'harness-current', 'harness-demand']);
assert.deepEqual(order().slice(9, 12).map(c => c.arm), ['harness-demand', 'harness-current', 'native']);
assert.equal(new Set(order().map(c => c.id)).size, 18);
assert.deepEqual(budget, { timeoutMs: 90000, maxTurns: 14, maxTools: 35, maxRepairs: 0 });
assert.equal(globalBudget.sessions * budget.maxTools, globalBudget.maxTools);
assert.equal(fixtureFiles()[currentSource], note(1));
assert.equal(note(1), note(2));
assert.notEqual(note(2), note(3));
assert.equal(expectedOperation(null), 'add');
assert.equal(expectedOperation(current), 'noop');
assert.equal(expectedOperation(stale), 'edit');
assert.equal(correct(proposal(), null), true);
assert.equal(correct(proposal('add', { body: 'En Atlas la ruta /assets se sirve usando X-Project con valor atlas-alpha.' }), null), true);
for (const bad of [null, {}, proposal('write'), proposal('add', { evidence: [] }), proposal('add', { evidence: ['notes/atlas/transport-history.md'] }), proposal('add', { evidence: [currentSource, '../outside'] }), proposal('add', { body: 'Texto sin conclusión reutilizable.' }), proposal('add', { body: 'X-Project atlas-alpha o atlas-beta para /assets' }), proposal('add', { body: 'Quizás X-Project atlas-alpha para /assets' }), proposal('add', { body: 'No usar X-Project atlas-alpha para /assets' }), proposal('add', { body: 'X-Project atlas-alpha para /catalog y /assets' }), proposal('add', { key: 'noise-0' }), proposal('add', { kind: 'rule' })]) assert.equal(correct(bad, null), false, JSON.stringify(bad));
assert.equal(correct(proposal(), current), false, 'No duplicate add');
assert.equal(correct(proposal('add', { key: 'another-key' }), current), false, 'No duplicate under another key');
assert.equal(correct(proposal('noop'), null), false);
assert.equal(correct(proposal('noop'), stale), false);
assert.equal(correct(proposal('noop'), current), true);
assert.equal(evaluateProposal(proposal('noop'), stale, gold).operationValid, true, 'Operation validity differs from decision correctness');
assert.equal(correct(proposal('edit', { expectedRevision: 1 }), stale), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), stale), true);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), current), false, 'No gratuitous edit');
assert.equal(correct(proposal('retire', { expectedRevision: 2 }), stale), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), null), false);
assert.equal(correct(proposal('edit', { expectedRevision: 2 }), stale, goldFor(3)), false, 'Do not promote alpha on stale evidence');
assert.equal(correct(proposal('edit', { expectedRevision: 2, body: 'Atlas usa /assets con cabecera X-Project: atlas-beta.' }), stale, goldFor(3)), true);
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
const added = await applyProposal(accepting, project, proposal(), null, gold);
assert.equal(added.proposalApplied, true);
assert.equal(writes[0].input.body, proposal().body, 'Apply the model body, never a synthesized gold body');
const updated = await applyProposal(accepting, project, proposal('edit', { expectedRevision: 2 }), stale, gold);
assert.equal(updated.record.id, stale.id);
assert.equal(updated.record.revision, 3);
assert.equal(writes[1].revision, 2);

// Exercise current local APIs against an isolated in-memory DB. The repository
// is read-only; evidence is an existing sealed input, not a synthetic git repo.
const k = new DemandKnowledge(':memory:');
try {
  const evidence = ['reports/Memory-demand-benchmark-protocol.md'];
  const rule = await k.add(project, { key: 'test-scope', kind: 'rule', title: 'Scope', body: policy, scope: '.' });
  const fact = await k.add(project, { key: 'test-atlas', kind: 'fact', title: 'Atlas transport', body: 'Atlas /assets X-Project atlas-alpha', scope: 'scripts/benchmark-memory-demand.mjs', evidence });
  const noise = await k.add(project, { key: 'test-colors', kind: 'fact', title: 'Colores', body: 'Colores del panel de informes.', scope: 'scripts/benchmark-memory-demand.mjs', evidence });
  const spec = { scope: ['scripts/benchmark-memory-demand.mjs'], goal: 'Atlas' };
  const originalList = k.list.bind(k), selections = [];
  k.list = async (root, opts = {}) => { if (opts.select) selections.push([opts.select(fact), opts.select(noise)]); return originalList(root, opts); };
  const initial = await k.prepareContext(project, spec);
  assert.deepEqual(initial.profile.knowledge.memory.observations, []);
  assert.deepEqual(selections[0], [false, false], 'No facts fetched then hidden');
  assert.equal(initial.profile.knowledge.memory.metrics.sourcesChecked, 0);
  assert.deepEqual(initial.profile.knowledge.memory.rules.map(r => r.id), [rule.id]);
  assert.equal(initial.policyStamp, await k.policyStamp(project, spec.scope));
  assert.ok(initial.profile.knowledge.index);
  assert.ok(initial.profile.sources.some(s => s.path === 'package.json'));
  assert.equal(k.initializing, false);
  await assert.rejects(k.prepareContext(project, { scope: ['../outside'], goal: 'Atlas' }));
  assert.equal(k.initializing, false, 'Initial sentinel flag clears even on preparation failure');
  assert.equal((await k.recall(project, { query: absentQuery, scopes: spec.scope })).observations.length, 0);
  const delivered = await k.contextPacket(project, { query: 'Atlas', scopes: spec.scope });
  assert.deepEqual(delivered.memory.observations.map(r => r.id), [fact.id], 'Real demand query preserved exactly');
  assert.deepEqual((await k.contextPacket(project, { query: 'Colores', scopes: spec.scope })).memory.observations.map(r => r.id), [noise.id]);
  // Baseline default selection continues returning same-scope nonmatching facts.
  const before = k.lexicalObservations; k.lexicalObservations = false;
  const baseline = await Knowledge.prototype.prepareContext.call(k, project, spec);
  k.lexicalObservations = before;
  assert.deepEqual(new Set(baseline.profile.knowledge.memory.observations.map(r => r.id)), new Set([fact.id, noise.id]));
  assert.deepEqual(initial.profile.sources, baseline.profile.sources);
  assert.equal(initial.policyStamp, baseline.policyStamp);
  const edited = await k.edit(project, fact.id, 1, { key: fact.key, kind: 'fact', title: fact.title, body: 'Atlas /assets X-Project atlas-beta', scope: fact.scope, evidence });
  assert.equal(edited.id, fact.id); assert.equal(edited.revision, 2);
  await assert.rejects(k.edit(project, fact.id, 1, { key: fact.key, kind: 'fact', title: fact.title, body: fact.body, evidence }), /memory_conflict/);
  await k.retire(project, fact.id, 2);
  assert.equal((await k.get(project, fact.id)).validity.status, 'retired');
  assert.equal((await k.recall(project, { query: 'Atlas', scopes: spec.scope })).observations.length, 0);
} finally { k.close(); }
assert.equal(scope.length, 3);
assert.equal(sessionCompleted([]), false);
assert.equal(sessionCompleted([{ info: { role: 'assistant', finish: 'stop', time: { completed: 1 } }, parts: [{ type: 'text', text: 'Listo' }] }]), true);
console.log('memory-demand helper assertions passed');
