import test from 'node:test';
import assert from 'node:assert/strict';
import { importar } from '../src/pipeline.mjs';

const csv = [
  'Fecha,Concepto,Importe,Cuenta',
  '02/01/2026,"Nómina, enero","1.500,00",ES11-0001',
  '03/01/2026,Café,-2.5,es11-0001',
  '2026-01-03,café,-2.5,ES11-0001',
  '2026-13-01,Mal mes,10,ES11-0001',
  '2026-01-05,Sin importe,0,ES11-0001',
  '2026-02-01,Alquiler,-700,ES22-0002',
].join('\n');

test('el extracto de ejemplo se importa de punta a punta', () => {
  const result = importar(csv, { today: '2026-12-31' });
  assert.deepEqual(result.rejected, [{ row: 3, reason: 'duplicado' }, { row: 4, reason: 'fecha' }, { row: 5, reason: 'cero' }]);
  assert.deepEqual(result.accepted.map(item => item.row), [1, 2, 6]);
  assert.deepEqual(result.report, {
    count: 3, balanceCents: 150000 - 250 - 70000,
    byAccount: [{ account: 'ES11-0001', count: 2, totalCents: 149750 }, { account: 'ES22-0002', count: 1, totalCents: -70000 }],
    byMonth: [{ month: '2026-01', incomeCents: 150000, expenseCents: 250 }, { month: '2026-02', incomeCents: 0, expenseCents: 70000 }],
  });
});

test('la fecha de hoy filtra los movimientos futuros', () => {
  const result = importar(csv, { today: '2026-01-31' });
  assert.deepEqual(result.rejected.filter(item => item.reason === 'futura'), [{ row: 6, reason: 'futura' }]);
});
