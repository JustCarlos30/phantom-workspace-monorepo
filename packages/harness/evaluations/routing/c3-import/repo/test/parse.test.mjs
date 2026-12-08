import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/parse.mjs';

test('separa cabecera y filas, con CRLF y líneas vacías', () => {
  const { header, rows } = parseCsv('fecha,concepto\r\n\r\n2026-01-02,Café\n  \n2026-01-03,Pan\n');
  assert.deepEqual(header, ['fecha', 'concepto']);
  assert.deepEqual(rows, [['2026-01-02', 'Café'], ['2026-01-03', 'Pan']]);
});

test('campos entrecomillados con comas y comillas escapadas', () => {
  const { rows } = parseCsv('a,b\n"x, y","di ""hola"""');
  assert.deepEqual(rows, [['x, y', 'di "hola"']]);
});

test('los campos sin comillas se recortan y los vacíos se conservan', () => {
  const { rows } = parseCsv('a,b,c\n 1 ,,3');
  assert.deepEqual(rows, [['1', '', '3']]);
});

test('comilla sin cerrar indica la línea física', () => {
  assert.throws(() => parseCsv('a,b\n\n1,"2'), /comilla sin cerrar en la línea 3/);
});

test('sin contenido no hay cabecera ni filas', () => {
  assert.deepEqual(parseCsv('  \n'), { header: [], rows: [] });
});
