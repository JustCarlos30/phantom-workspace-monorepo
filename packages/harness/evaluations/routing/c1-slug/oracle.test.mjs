// Oráculo oculto del caso 1. Se ejecuta FUERA del workspace con ROUTING_WORKSPACE apuntando a la copia del brazo.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { slugify } = await import(pathToFileURL(path.join(process.env.ROUTING_WORKSPACE, 'src/slug.mjs')).href);

const table = [
  ['Hola Mundo', 'hola-mundo'], ['  Hola,   mundo!  ', 'hola-mundo'], ['Canción de Año Nuevo', 'cancion-de-ano-nuevo'],
  ['Ñandú--Über', 'nandu-uber'], ['a_b c', 'a-b-c'], ['---', ''], ['Año 2026: ¡Fin!', 'ano-2026-fin'], ['😀 Hola 😀', 'hola'],
  ['ya-es-slug', 'ya-es-slug'], ['MAYÚSCULAS Y minúsculas', 'mayusculas-y-minusculas'], ['\tTabs\ny saltos\r\n', 'tabs-y-saltos'],
  ['x'.repeat(300), 'x'.repeat(300)], ['Crème brûlée à la façon', 'creme-brulee-a-la-facon'], ['  ', ''],
];
for (const [input, expected] of table) test(`slugify(${JSON.stringify(input.slice(0, 30))})`, () => assert.equal(slugify(input), expected));
test('idempotente sobre su propia salida', () => { for (const [input] of table) assert.equal(slugify(slugify(input)), slugify(input)); });
test('rechaza entradas que no son string', () => { for (const bad of [undefined, null, 7, {}, ['a']]) assert.throws(() => slugify(bad), TypeError); });
