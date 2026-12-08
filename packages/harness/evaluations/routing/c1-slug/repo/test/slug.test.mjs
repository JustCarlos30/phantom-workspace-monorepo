import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/slug.mjs';

test('une las palabras con guiones y pasa a minúsculas', () => {
  assert.equal(slugify('Hola Mundo'), 'hola-mundo');
});

test('colapsa separadores consecutivos y recorta los extremos', () => {
  assert.equal(slugify('  Hola,   mundo!  '), 'hola-mundo');
});

test('quita los acentos y la eñe en vez de convertirlos en guiones', () => {
  assert.equal(slugify('Canción de Año Nuevo'), 'cancion-de-ano-nuevo');
});

test('texto vacío o sin caracteres útiles da cadena vacía', () => {
  assert.equal(slugify(''), '');
  assert.equal(slugify(' - - '), '');
});

test('una entrada que no es string lanza TypeError', () => {
  assert.throws(() => slugify(42), TypeError);
});
