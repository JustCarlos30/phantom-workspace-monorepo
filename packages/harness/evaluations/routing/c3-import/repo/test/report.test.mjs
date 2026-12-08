import test from 'node:test';
import assert from 'node:assert/strict';
import { report } from '../src/report.mjs';

const item = (date, cents, account) => ({ row: 1, date, concept: 'x', cents, account });

test('agrega por cuenta y por mes con orden ascendente', () => {
  const result = report([item('2026-02-03', -500, 'ES00-0002'), item('2026-01-31', 1000, 'ES00-0001'), item('2026-02-10', 250, 'ES00-0001'), item('2026-02-11', -100, 'ES00-0001')]);
  assert.deepEqual(result, {
    count: 4, balanceCents: 650,
    byAccount: [{ account: 'ES00-0001', count: 3, totalCents: 1150 }, { account: 'ES00-0002', count: 1, totalCents: -500 }],
    byMonth: [{ month: '2026-01', incomeCents: 1000, expenseCents: 0 }, { month: '2026-02', incomeCents: 250, expenseCents: 600 }],
  });
});

test('sin registros devuelve ceros y listas vacías', () => {
  assert.deepEqual(report([]), { count: 0, balanceCents: 0, byAccount: [], byMonth: [] });
});
