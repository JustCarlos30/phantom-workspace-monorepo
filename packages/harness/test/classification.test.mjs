import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { contract, lintContract } from '../src/contract.mjs';
import { aggregate } from '../src/ledger.mjs';
import { board, renderBoard } from '../src/board.mjs';

const base = (workspace = '/w', extra = {}) => ({
  goal: 'g', lane: 'direct', workspace, scope: ['src/a.mjs'],
  checks: [{ name: 'c', argv: ['node', '--test', 't.mjs'] }], ...extra,
});
const good = { mode: 'defined', risk: 'low', reasons: ['uno'], docs: ['doc'] };

test('contrato acepta y conserva classification válida', () => {
  assert.deepEqual(contract(base('/w', { classification: good })).classification, good);
  assert.deepEqual(contract(base('/w', { classification: { mode: 'research', risk: 'high', reasons: [' a '] } })).classification,
    { mode: 'research', risk: 'high', reasons: ['a'] });
});

test('contrato sin classification no la añade', () => {
  assert.equal('classification' in contract(base()), false);
});

test('contrato rechaza classification inválida', () => {
  const bad = [
    { ...good, mode: 'otro' }, { ...good, risk: 'extreme' }, { ...good, reasons: [] },
    { ...good, reasons: ['a', 'a'] }, { ...good, reasons: ['a', 'b', 'c', 'd', 'e', 'f'] }, { ...good, reasons: [' '] },
    { ...good, reasons: ['x'.repeat(501)] }, { ...good, docs: Array(11).fill(0).map((_, i) => `d${i}`) },
    { ...good, docs: ['d', 'd'] }, { ...good, extra: 1 }, 'high', null,
  ];
  for (const classification of bad) assert.throws(() => contract(base('/w', { classification })), JSON.stringify(classification));
});

test('lint exige riesgo alto si el alcance toca judgeRequired', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cls-'));
  try {
    await writeFile(path.join(dir, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['src/a.mjs'] }));
    const lint = async (classification, scope = ['src/a.mjs']) => (await lintContract(base(dir, {
      scope, judge: { requirements: ['r'] }, ...(classification ? { classification } : {}),
    }))).errors;
    for (const risk of ['low', 'medium']) {
      const errors = await lint({ ...good, risk });
      assert.ok(errors.some(e => e.includes('src/a.mjs') && e.includes(risk)), risk);
    }
    assert.deepEqual(await lint({ ...good, risk: 'high' }), []);
    assert.deepEqual(await lint(null), []);
    assert.deepEqual(await lint({ ...good, risk: 'low' }, ['src/b.mjs']), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('ledger agrupa por risk y mode con grupo sin clasificar', () => {
  const rec = (id, risk, mode) => ({ source: 'phantom', sessionId: id, day: '2026-11-10', project: '/w', risk, mode });
  const records = [rec('a', 'low', 'defined'), rec('b', 'low', 'research'), rec('c', 'high', 'defined'), rec('d', null, null)];
  const count = (by) => Object.fromEntries(aggregate(records, { by }).map(row => [row.key, row.records]));
  assert.deepEqual(count('risk'), { null: 1, low: 2, high: 1 });
  assert.deepEqual(count('mode'), { null: 1, defined: 2, research: 1 });
});

test('tablero cuenta por riesgo y modo, sin clasificar y live aparte', () => {
  const t = (id, lane, classification) => ({ id, status: 'completed', contract: { lane, ...(classification ? { classification } : {}) } });
  const tasks = [
    t('a', 'direct', { mode: 'defined', risk: 'low', reasons: ['x'] }),
    t('b', 'direct', { mode: 'defined', risk: 'high', reasons: ['x'] }),
    t('c', 'direct'), t('d', 'live'),
  ];
  const data = board({ tasks, runs: [] });
  assert.deepEqual(data.classification.byRisk, { low: 1, high: 1, unclassified: 1 });
  assert.deepEqual(data.classification.byMode, { defined: 2, unclassified: 1 });
  assert.equal(data.classification.live, 1);
  assert.match(renderBoard(data), /# Clasificación/);
});
