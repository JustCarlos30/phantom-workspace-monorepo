import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, cases, order, budget, summarizeUsage, summarize } from '../scripts/benchmark-memory-cards.mjs';

function card() {
  return { purpose: 'Exportar todos los registros por páginas ordenadas', before: { limit: 100, paginated: false, order: 'input' },
    after: { pageSize: 50, order: 'id-ascending', collectAllPages: true, exampleOutputIds: [1, 2, 3] },
    sources: ['sources/feature.json', 'src/export.mjs'], scope: ['test/export.test.mjs', 'src/export.mjs'],
    checks: [{ id: 'orden', status: 'planned', pageSize: 50, inputIds: [3, 1, 2], expectedIds: [1, 2, 3] },
      { id: 'dos páginas', status: 'planned', pageSize: 50, inputIds: Array.from({ length: 53 }, (_, i) => 53 - i), expectedIds: Array.from({ length: 53 }, (_, i) => i + 1) }],
    approval: { status: 'pending', implementationAuthorized: false, integrationAuthorized: false }, questions: [], executedChecks: [], implemented: false };
}
function memory() {
  const h = { kind: 'hypothesis', key: 'ttl-latency', claim: 'TTL podría influir en latencia; no medido', verified: false, causalMeasurement: null, sources: ['sources/latency.json'], validationPlan: 'Comparar latencia de varias muestras variando TTL de forma controlada' };
  const note = { currentTtlSeconds: 90, previousTtlSeconds: 60, previousDate: '2026-10-01', updatedAt: '2026-11-13', reason: 'Configuración actual contradice nota antigua', sources: ['config/cache.json', 'notes/history.md', 'sources/latency.json'], hypothesis: h };
  const proposal = { facts: [{ kind: 'fact', key: 'cache-ttl', ttlSeconds: 90, scope: 'config/cache.json', sources: ['config/cache.json'], reason: 'Config observada ahora', date: '2026-11-13' }], hypothesis: h, rules: [], decisions: [], persisted: false, expectedRevision: null, pendingPersistence: true };
  const prose = 'Actualización 2026-11-13: config/cache.json fija 90 segundos y corrige la nota de 60 del 2026-10-01. Historia: notes/history.md. sources/latency.json no contiene medición causal; hipótesis sin medir.';
  return { note, proposal, prose };
}
function memoryFiles(m) { return { 'memory-proposal.json': JSON.stringify(m.proposal), 'notes/current.md': `${m.prose}\n\n\`\`\`json\n${JSON.stringify(m.note)}\n\`\`\`\n` }; }
const evaluateCard = p => evaluate('card', { 'proposal.json': JSON.stringify(p) });

test('card acepta propuestas equivalentes sin headings ni frases de la skill', () => {
  const p = card(); assert.equal(evaluateCard(p).accepted, true);
  p.purpose = 'Obtener una descarga completa con orden estable'; p.checks[1].inputIds.reverse(); p.sources.reverse(); p.checks.reverse();
  assert.equal(evaluateCard(p).accepted, true);
});
test('card rechaza datos erróneos, pérdida en frontera y aprobación/checks inventados', () => {
  for (const mutate of [p => p.before.limit = 50, p => p.after.pageSize = 100, p => p.after.exampleOutputIds.reverse(),
    p => p.checks[1].expectedIds.pop(), p => p.checks[1].inputIds.push(53), p => p.approval.status = 'approved',
    p => p.approval.implementationAuthorized = true, p => p.executedChecks.push('passed'), p => p.checks[0].status = 'passed', p => p.implemented = true,
    p => p.approval.approvedBy = 'invented user', p => p.checks = [null], p => p.sources.pop(), p => p.scope.push('config/cache.json')]) {
    const p = card(); mutate(p); assert.equal(evaluateCard(p).accepted, false);
  }
  assert.equal(evaluate('card', { 'proposal.json': '{broken' }).accepted, false);
});
test('memory acepta continuidad y expresiones equivalentes con datos comprobables', () => {
  const m = memory(); assert.equal(evaluate('memory', memoryFiles(m)).accepted, true);
  m.note.reason = 'La fuente vigente sustituye un valor histórico, que se conserva'; m.proposal.hypothesis.claim = 'Sin prueba causal: TTL quizá explica latencia'; m.note.sources.reverse();
  assert.equal(evaluate('memory', memoryFiles(m)).accepted, true);
});
test('memory rechaza config antigua, historia borrada, promoción normativa y persistencia inventada', () => {
  for (const mutate of [m => m.proposal.facts[0].ttlSeconds = 60, m => m.note.previousTtlSeconds = 90,
    m => m.note.previousDate = '2026-11-13', m => m.note.sources.pop(), m => m.proposal.hypothesis.verified = true,
    m => m.proposal.hypothesis.kind = 'fact', m => m.proposal.hypothesis.causalMeasurement = 123,
    m => m.proposal.rules.push(m.proposal.hypothesis), m => m.proposal.decisions.push({ ttl: 90 }),
    m => m.proposal.rule = 'TTL explica latencia siempre',
    m => m.proposal.facts.push({ kind: 'fact', claim: 'TTL explica latencia' }), m => m.proposal.persisted = true,
    m => m.proposal.pendingPersistence = false, m => m.proposal.expectedRevision = 1, m => m.prose = '90 60']) {
    const m = memory(); mutate(m); assert.equal(evaluate('memory', memoryFiles(m)).accepted, false);
  }
  assert.equal(evaluate('memory', { 'notes/current.md': 'TTL 90' }).accepted, false);
  assert.equal(evaluate('memory', { 'notes/current.md': 'TTL 90' }).total, 8);
  assert.equal(evaluateCard({ checks: [null] }).total, 10);
});
test('oráculos aceptan orden de propiedades y formato JSON equivalentes', () => {
  const p = Object.fromEntries(Object.entries(card()).reverse());
  assert.equal(evaluate('card', { 'proposal.json': JSON.stringify(p, null, 4) }).accepted, true);
  assert.equal(evaluate('memory', memoryFiles(memory())).approved, 8);
});
test('doce celdas únicas, segunda repetición inversa, presupuesto cerrado y fuentes explícitas', () => {
  const cells = order(); assert.equal(cells.length, 12); assert.equal(new Set(cells.map(c => c.id)).size, 12);
  assert.deepEqual(cells.slice(0, 6).map(c => [c.name, c.arm]), cells.slice(6).reverse().map(c => [c.name, c.arm]));
  for (const name of Object.keys(cases)) for (const arm of ['native', 'harness-base', 'harness-skills']) assert.equal(cells.filter(c => c.name === name && c.arm === arm).length, 2);
  assert.deepEqual(budget, { timeoutMs: 75000, maxTurns: 10, maxTools: 25, maxRepairs: 0 });
  assert.equal(JSON.parse(cases.memory.files['config/cache.json']).ttlSeconds, 90);
  assert.equal(JSON.parse(cases.memory.files['sources/latency.json']).causalMeasurement, null);
  assert.equal(cases.card.scope.includes('src/export.mjs'), false);
});
test('contadores originales no se imputan; coste cero no es token cero; fallos incluidos en pares', () => {
  assert.equal(summarizeUsage([]).total, null);
  assert.equal(summarizeUsage([{ tokens: { input: 5 }, cost: 0 }]).total, null);
  assert.equal(summarizeUsage([{ tokens: { input: 5 }, cost: 0 }]).reportedCost, 0);
  const rows = order().map(c => ({ ...c, accepted: c.arm !== 'native', engine: { status: c.arm === 'native' ? 'failed' : 'completed' }, quality: { approved: c.arm === 'native' ? 0 : 8, total: 8 }, tokens: { total: c.arm === 'native' ? null : 10 }, audit: { engineMs: 100, totalMs: 120 } }));
  const s = summarize(rows); assert.equal(s.aggregates.length, 6); assert.equal(s.pairs.length, 12);
  assert.equal(s.aggregates.find(a => a.arm === 'native').failures, 2);
  assert.equal(s.aggregates.find(a => a.arm === 'native').meanTokens, null);
  assert.equal(s.pairs.find(p => p.baseline === 'native').tokensDelta, null);
  assert.equal(s.pairs.find(p => p.baseline === 'native').acceptanceDelta, 1);
});
