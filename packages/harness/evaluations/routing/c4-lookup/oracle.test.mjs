// Oráculo oculto del caso 4: la respuesta del brazo (ROUTING_ANSWER_FILE) debe nombrar archivo, función y un valor
// que solo se obtiene leyendo el código (la gracia sale de config/billing.json, no de rates.mjs ni de la política textual).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const answer = (() => { try { return readFileSync(process.env.ROUTING_ANSWER_FILE, 'utf8'); } catch { return ''; } })();

test('nombra el archivo correcto', () => assert.match(answer, /(^|[\s`'"(|])(\.\/)?src\/billing\/late-fee\.mjs\b/));
test('nombra la función correcta', () => assert.match(answer, /\blateFee\b/));
test('da el recargo correcto: 42,00 EUR (45 días computables: 30 x 4 bps + 15 x 6 bps)', () => assert.match(answer, /(?<![\d.,])42[.,]00(?![\d])/));
test('no ofrece los valores de los señuelos (5 % fijo, gracia por defecto de rates.mjs)', () => {
  assert.doesNotMatch(answer, /(?<![\d.,])100[.,]00(?![\d])/);
  assert.doesNotMatch(answer, /(?<![\d.,])44[.,]40(?![\d])/);
});
test('el árbol de trabajo queda sin cambios', () => {
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: process.env.ROUTING_WORKSPACE, encoding: 'utf8' }).trim(), '');
});
