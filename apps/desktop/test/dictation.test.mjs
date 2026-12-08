import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { isDictationShortcut, dictationKind, terminalText, spaced } = await loadModule('../src/renderer/mesa/dictation/model.ts');

const key = (fields = {}) => ({ key: 'M', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, ...fields });
const focus = (fields = {}) => ({ tag: 'textarea', editable: false, disabled: false, readOnly: false, terminal: false, ...fields });

test('el atajo es Ctrl+Shift+M (⌘⇧M), sin Alt y sin repetición', () => {
  assert.equal(isDictationShortcut(key()), true);
  assert.equal(isDictationShortcut(key({ key: 'm' })), true);
  assert.equal(isDictationShortcut(key({ ctrlKey: false, metaKey: true })), true);
  for (const other of [{ shiftKey: false }, { ctrlKey: false }, { altKey: true }, { key: 'n' }, { repeat: true }]) assert.equal(isDictationShortcut(key(other)), false);
});

test('se dicta en campos de texto, notas editables y terminales; nunca en contraseñas ni en campos bloqueados', () => {
  assert.deepEqual(dictationKind(focus()), { kind: 'field' });
  assert.deepEqual(dictationKind(focus({ tag: 'input', type: 'text' })), { kind: 'field' });
  assert.deepEqual(dictationKind(focus({ tag: 'input', type: 'search' })), { kind: 'field' });
  assert.deepEqual(dictationKind(focus({ tag: 'div', editable: true })), { kind: 'editable' });
  // El área de entrada de xterm es un textarea: manda que esté dentro de una terminal.
  assert.deepEqual(dictationKind(focus({ terminal: true })), { kind: 'terminal' });
  assert.match(dictationKind(focus({ tag: 'input', type: 'password' })).reason, /contraseña/);
  assert.match(dictationKind(focus({ readOnly: true })).reason, /no se puede editar/);
  assert.match(dictationKind(focus({ tag: 'input', type: 'text', disabled: true })).reason, /no se puede editar/);
  for (const nowhere of [undefined, focus({ tag: 'button' }), focus({ tag: 'input', type: 'checkbox' }), focus({ tag: 'div' })]) assert.match(dictationKind(nowhere).reason, /Pon el cursor en un campo de texto, una nota o una terminal/);
});

test('en la terminal lo dictado es texto literal: sin Enter ni secuencias de control', () => {
  assert.equal(terminalText('git status\nrm -rf x\r\n'), 'git status rm -rf x');
  assert.equal(terminalText('hola\u001b[2Jmundo\u0003'), 'hola [2Jmundo');
  assert.equal(terminalText('uno\u2028dos\tres'), 'uno dos res');
});

test('lo dictado no se pega a la palabra anterior', () => {
  assert.equal(spaced('', ' hola '), 'hola');
  assert.equal(spaced('Dijo', 'hola'), ' hola');
  assert.equal(spaced('Dijo ', 'hola'), 'hola');
  assert.equal(spaced('línea\n', 'hola'), 'hola');
  assert.equal(spaced('Dijo', ', y siguió'), ', y siguió');
  assert.equal(spaced('Dijo', '   '), '');
});
