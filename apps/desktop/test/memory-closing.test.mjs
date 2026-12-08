import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { withoutMemoryNoop, shownParts, lastSaid, sessionState } = await loadModule('../../../packages/ui/src/patterns/session/model.ts');

const text = value => ({ type: 'text', text: value });
const reply = (parts, status = 'done') => ({ id: 'a', role: 'assistant', status, parts });

test('quita el cierre «memoria: noop» cuando es la última línea no vacía', () => {
  for (const closing of [
    'memoria: noop',
    'memoria: noop (sin hallazgos)',
    'Memoria: NOOP (Sin Hallazgos)',
    'MEMORIA :   noop',
    'memoria:noop',
    '**memoria: noop** (nada nuevo)',
    '**memoria:** noop',
    '_memoria: noop (nada)_',
    '*memoria: noop*',
    '`memoria: noop (motivo)`',
    '`memoria: noop` (motivo con `código`)',
    '- memoria: noop',
    '> memoria: noop (cita)',
    '  memoria: noop — cambio mecánico  ',
    'memoria: noop, nada que guardar.',
    'memoria: noop\n\n\n',
    'memoria: noop (motivo)\r\n',
  ]) assert.equal(withoutMemoryNoop(`Hecho.\n\n${closing}`), 'Hecho.', closing);
  assert.equal(withoutMemoryNoop('Uno.\nDos.\nmemoria: noop'), 'Uno.\nDos.');
});

test('conserva add, edit y retire, y lo que solo se parece', () => {
  for (const kept of [
    'Hecho.\n\nmemoria: add bug.ui.algo',
    'Hecho.\n\nmemoria: edit bug.ui.algo',
    'Hecho.\n\n**memoria: retire** bug.ui.algo',
    'Hecho.\n\nmemoria: noopera',
    'Hecho.\n\nLa memoria: noop',
    'Cierra con memoria: noop (motivo)',
    'Sin cierre.',
    '',
  ]) assert.equal(withoutMemoryNoop(kept), kept, kept);
});

test('no toca menciones a mitad de texto ni bloques de código', () => {
  const middle = 'El cierre es:\n\nmemoria: noop (motivo)\n\ny después sigue el texto.';
  assert.equal(withoutMemoryNoop(middle), middle);
  const fenced = 'Ejemplo:\n\n```\nmemoria: noop\n```';
  assert.equal(withoutMemoryNoop(fenced), fenced);
  const open = 'Ejemplo:\n\n```md\nHecho.\nmemoria: noop';
  assert.equal(withoutMemoryNoop(open), open);
  assert.equal(withoutMemoryNoop('```\nx\n```\n\nmemoria: noop'), '```\nx\n```');
});

test('si el mensaje era solo el cierre, queda vacío', () => {
  assert.equal(withoutMemoryNoop('memoria: noop (nada)'), '');
  assert.equal(withoutMemoryNoop('\n\n  memoria: noop\n'), '');
});

test('en streaming no enseña el cierre a medio escribir, pero sí lo demás', () => {
  for (const partial of ['m', 'mem', 'memoria', 'memoria:', 'memoria: ', 'memoria: n', 'memoria: noo', '**memoria: no', 'memoria: noop (sin ha'])
    assert.equal(withoutMemoryNoop(`Hecho.\n\n${partial}`, true), 'Hecho.', partial);
  for (const shown of ['memoria: a', 'memoria: add bug.x', 'memoria: e', 'memo de', 'mejor así', 'memoria: nota'])
    assert.equal(withoutMemoryNoop(`Hecho.\n\n${shown}`, true), `Hecho.\n\n${shown}`, shown);
  assert.equal(withoutMemoryNoop('Hecho.\n\nmemoria: no'), 'Hecho.\n\nmemoria: no');
});

test('shownParts solo cambia el texto final del agente y no muta el mensaje', () => {
  const message = reply([text('Primero.'), { type: 'tool', id: 't', name: 'bash', detail: 'ls', status: 'done' }, text('Listo.\n\nmemoria: noop (nada)')]);
  const frozen = structuredClone(message);
  const parts = shownParts(message);
  assert.deepEqual(parts.map(part => part.text), ['Primero.', undefined, 'Listo.']);
  assert.deepEqual(message, frozen);

  assert.deepEqual(shownParts(reply([text('Hecho.'), text('memoria: noop')])), [text('Hecho.')]);
  assert.deepEqual(shownParts(reply([text('memoria: noop')])), []);

  const notLast = reply([text('memoria: noop'), { type: 'tool', id: 't', name: 'bash', detail: 'ls', status: 'running' }]);
  assert.equal(shownParts(notLast), notLast.parts);
  const added = reply([text('Hecho.\n\nmemoria: add bug.x')]);
  assert.equal(shownParts(added), added.parts);
  const mine = { id: 'u', role: 'user', status: 'done', parts: [text('escribe\nmemoria: noop')] };
  assert.equal(shownParts(mine), mine.parts);
  assert.deepEqual(shownParts(reply([text('Hecho.\n\nmemoria: n')], 'streaming')), [text('Hecho.')]);
  assert.deepEqual(shownParts(reply([text('Hecho.\n\nmemoria: n')], 'done')), [text('Hecho.\n\nmemoria: n')]);
});

test('el resumen de la sesión no trae el cierre', () => {
  const session = messages => ({ id: 's', title: 'S', provider: 'claude', unseen: true, messages });
  assert.equal(lastSaid(session([reply([text('Renombrada.\n\nmemoria: noop (mecánico)')])])), 'Renombrada.');
  assert.equal(lastSaid(session([reply([text('Antes.')]), reply([text('memoria: noop')])])), 'Antes.');
  assert.equal(lastSaid(session([reply([text('memoria: noop')])])), undefined);
  assert.equal(lastSaid(session([reply([text('Guardado.\n\nmemoria: edit bug.x')])])), 'Guardado.\n\nmemoria: edit bug.x');
  assert.equal(sessionState(session([reply([text('memoria: noop')])])).reason, undefined);
});
