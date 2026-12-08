// Oráculo oculto del caso 3: casos límite de cada módulo y del flujo completo, ejecutado fuera del workspace.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const load = file => import(pathToFileURL(path.join(process.env.ROUTING_WORKSPACE, file)).href);
const { parseCsv } = await load('src/parse.mjs');
const { normalizeRow } = await load('src/normalize.mjs');
const { validate } = await load('src/validate.mjs');
const { report } = await load('src/report.mjs');
const { importar } = await load('src/pipeline.mjs');

test('parseCsv: comillas, comas finales, espacios y números de línea', () => {
  assert.deepEqual(parseCsv('A , B ,C\n"  x  " , y ,\n,,\n"",1'), { header: ['A', 'B', 'C'], rows: [['  x  ', 'y', ''], ['', '', ''], ['', '1']] });
  assert.deepEqual(parseCsv('\n\n\nh\r1\r\n2'), { header: ['h'], rows: [['1'], ['2']] });
  assert.deepEqual(parseCsv('a,b\n"a ""b"" c",d'), { header: ['a', 'b'], rows: [['a "b" c', 'd']] });
  assert.throws(() => parseCsv('h\n\n\n"abc'), /comilla sin cerrar en la línea 4/);
  assert.throws(() => parseCsv('h\n"a"x,1'), /carácter inesperado tras comilla en la línea 2/);
  assert.throws(() => parseCsv('h\n"a"  ,1\n"b""'), /comilla sin cerrar en la línea 3/);
  assert.deepEqual(parseCsv('h\n"a"  ,1').rows, [['a', '1']]);
});

const header = ['concepto', 'IMPORTE', 'Fecha', 'cuenta', 'extra'];
const make = (fecha, importe, cuenta = 'ES01-0001', concepto = 'c') => [concepto, importe, fecha, cuenta, 'zzz'];
const cents = (importe, fecha = '2026-01-01') => normalizeRow(make(fecha, importe), header);

// Nota: se quitó la entrada '  9,99 ' (importe con espacios): docs/PIPELINE.md no define el recorte del importe, así que exigirlo no era justo.
test('normalizeRow: importes con todas las combinaciones de separadores', () => {
  const ok = { '1': 100, '0,5': 50, '0.05': 5, '12,34': 1234, '1.234': 123400, '1,234': 123400, '1.234,5': 123450, '1,234.56': 123456, '12.345.678': 1234567800, '1.234.567,89': 123456789, '-0': 0, '+7,25': 725, '-1.000': -100000 };
  for (const [input, expected] of Object.entries(ok)) assert.deepEqual(cents(input), { date: '2026-01-01', concept: 'c', cents: expected, account: 'ES01-0001' }, input);
  for (const bad of ['', '-', '1,2,3', '1.2.3', '1.234,567', '12.34.567', '1234.567', '1.2345', '1,23.4,5', 'abc', '1 000', '1.', ',5', '1,234,56', '1.234.5', '--1', '€5']) assert.deepEqual(cents(bad), { error: 'importe' }, JSON.stringify(bad));
  assert.ok(Object.is(cents('-0').cents, 0));
});

test('normalizeRow: calendario, formatos de fecha y precedencia de errores', () => {
  const date = value => normalizeRow(make(value, '1'), header);
  for (const [input, iso] of [['1/2/2026', '2026-02-01'], ['29/02/2024', '2024-02-29'], ['29/2/2000', '2000-02-29'], ['31/12/1999', '1999-12-31'], ['2026-04-30', '2026-04-30']]) assert.equal(date(input).date, iso, input);
  for (const bad of ['29/02/2023', '29/02/1900', '31/04/2026', '0/1/2026', '1/0/2026', '32/01/2026', '2026-2-01', '2026-02-1', '01-02-2026', '1/1/26', '2026/01/01', '']) assert.deepEqual(date(bad), { error: 'fecha' }, JSON.stringify(bad));
  assert.deepEqual(normalizeRow(make('mala', 'mala', 'mala', ' '), header), { error: 'fecha' });
  assert.deepEqual(normalizeRow(make('2026-01-01', 'mala', 'mala', ' '), header), { error: 'importe' });
  assert.deepEqual(normalizeRow(make('2026-01-01', '1', 'mala', ' '), header), { error: 'cuenta' });
  assert.deepEqual(normalizeRow(make('2026-01-01', '1', 'ES01-0001', ' \t '), header), { error: 'concepto' });
  assert.deepEqual(normalizeRow(['a', 'b'], header), { error: 'columnas' });
  assert.deepEqual(normalizeRow(make('2026-01-01', '1', ' es99-1234 ', ' a \t b\n c '), header), { date: '2026-01-01', concept: 'a b c', cents: 100, account: 'ES99-1234' });
  for (const bad of ['ES1-0001', 'ES01-001', 'ES01 0001', 'XX01-0001', 'ES01-00012', 'ESAB-0001']) assert.deepEqual(normalizeRow(make('2026-01-01', '1', bad), header), { error: 'cuenta' }, bad);
  assert.throws(() => normalizeRow(['1', '2', '3'], ['fecha', 'importe', 'cuenta']), /falta la columna concepto/);
});

const rec = (date, concept, cents, account = 'ES01-0001') => ({ date, concept, cents, account });
test('validate: prioridad de reglas, duplicados solo de aceptados y filas', () => {
  const records = [
    rec('2026-01-01', 'Luz', -100), rec('2026-01-01', 'luz', -100), rec('2026-01-01', 'LUZ', -100, 'ES01-0002'), rec('2026-01-01', 'Luz', -101),
    rec('2026-02-01', 'Futuro', 0), { error: 'cuenta' }, rec('2026-03-01', 'Futuro', 5), rec('2026-03-01', 'Futuro', 5), rec('2026-01-01', 'Luz', -100),
  ];
  const { accepted, rejected } = validate(records, { today: '2026-02-15' });
  assert.deepEqual(accepted.map(item => item.row), [1, 3, 4]);
  assert.deepEqual(rejected, [{ row: 2, reason: 'duplicado' }, { row: 5, reason: 'cero' }, { row: 6, reason: 'cuenta' }, { row: 7, reason: 'futura' }, { row: 8, reason: 'futura' }, { row: 9, reason: 'duplicado' }]);
  assert.deepEqual(accepted[0], { row: 1, date: '2026-01-01', concept: 'Luz', cents: -100, account: 'ES01-0001' });
  assert.deepEqual(validate([], { today: '2026-01-01' }), { accepted: [], rejected: [] });
  assert.equal(validate([rec('2026-01-01', 'x', 1)], { today: '2026-01-01' }).accepted.length, 1, 'hoy no es futuro');
});

test('report: orden, signos y mes por fecha', () => {
  const item = (date, cents, account) => ({ row: 1, date, concept: 'x', cents, account });
  const result = report([item('2026-12-31', -1, 'ES01-0010'), item('2026-01-01', 7, 'ES01-0002'), item('2025-12-31', 3, 'ES01-0010'), item('2026-01-15', -9, 'ES01-0002')]);
  assert.deepEqual(result, {
    count: 4, balanceCents: 0,
    byAccount: [{ account: 'ES01-0002', count: 2, totalCents: -2 }, { account: 'ES01-0010', count: 2, totalCents: 2 }],
    byMonth: [{ month: '2025-12', incomeCents: 3, expenseCents: 0 }, { month: '2026-01', incomeCents: 7, expenseCents: 9 }, { month: '2026-12', incomeCents: 0, expenseCents: 1 }],
  });
});

test('importar: extracto con casos mezclados', () => {
  const text = [
    ' IMPORTE , cuenta,Fecha ,concepto',
    '"1.234,50", es01-0001 ,05/01/2026,"Cobro ""A"", enero"',
    '',
    '-10,ES01-0001,2026-01-06,  Café   largo ',
    '-10,ES01-0001,2026-01-06,café largo',
    '5,ES01-0001,2026-02-30,Fecha mala',
    '0,ES01-0001,2026-01-07,Cero',
    '7,ES01-0001,2027-01-01,Futuro',
    '1,2,3',
    '-10,ES01-0001,2026-01-06,Café largo',
    '-0,50,ES01-0001,2026-01-08,Coma extra',
    '3,ES01-0002,2026-01-09,Otra',
  ].join('\r\n');
  const result = importar(text, { today: '2026-06-01' });
  assert.deepEqual(result.rejected, [
    { row: 3, reason: 'duplicado' }, { row: 4, reason: 'fecha' }, { row: 5, reason: 'cero' }, { row: 6, reason: 'futura' }, { row: 7, reason: 'columnas' },
    { row: 8, reason: 'duplicado' }, { row: 9, reason: 'columnas' },
  ]);
  assert.deepEqual(result.accepted.map(item => [item.row, item.cents, item.concept]), [[1, 123450, 'Cobro "A", enero'], [2, -1000, 'Café largo'], [10, 300, 'Otra']]);
  assert.deepEqual(result.report, {
    count: 3, balanceCents: 123450 - 1000 + 300,
    byAccount: [{ account: 'ES01-0001', count: 2, totalCents: 122450 }, { account: 'ES01-0002', count: 1, totalCents: 300 }],
    byMonth: [{ month: '2026-01', incomeCents: 123750, expenseCents: 1000 }],
  });
});
