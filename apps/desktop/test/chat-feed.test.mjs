import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { ChatFeed, applyMessageDelta } = await loadModule('../src/main/chat-feed.ts');

const parsers = { message: value => { if (typeof value?.id !== 'string' || !Array.isArray(value.parts)) throw new Error('mensaje inválido'); return { id: value.id, role: value.role, status: value.status, parts: value.parts.map(part => ({ ...part })) }; }, patch: value => value };
const base = { type: 'chat.update', workspaceId: 'w', nodeId: 'a', provider: 'claude' };
const chat = () => ({ provider: 'claude', running: false, model: null, messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hola' }] }, { id: 'r1', role: 'assistant', status: 'done', parts: [{ type: 'text', text: 'qué tal' }] }], queue: [] });

test('un chat.update inserta o sustituye por id y deja intacto lo que no cambia', () => {
  const feed = new ChatFeed(parsers);
  assert.equal(feed.apply({ ...base, running: true, messages: [] }), 'reload', 'una conversación desconocida se pide al host');
  feed.load('a', chat());
  const before = feed.get('a');
  assert.equal(feed.apply({ ...base, running: true, meta: { model: 'sonnet' }, messages: [{ id: 'u2', role: 'user', parts: [{ type: 'text', text: 'sigue' }] }, { id: 'r2', role: 'assistant', status: 'streaming', parts: [] }] }), 'changed');
  const after = feed.get('a');
  assert.deepEqual(after.messages.map(message => message.id), ['u1', 'r1', 'u2', 'r2']);
  assert.equal(after.running, true); assert.deepEqual(after.meta, { model: 'sonnet' }); assert.equal(after.model, null, 'lo que el evento no trae se conserva');
  assert.equal(after.messages[0], before.messages[0]); assert.equal(after.messages[1], before.messages[1]);
  // El mismo contenido otra vez no cambia nada: ni la conversación ni sus mensajes cambian de identidad.
  assert.equal(feed.apply({ ...base, running: true, meta: { model: 'sonnet' }, messages: [{ id: 'r2', role: 'assistant', status: 'streaming', parts: [] }] }), 'same');
  assert.equal(feed.get('a'), after);
  assert.equal(feed.apply({ ...base, provider: 'codex', running: false, messages: [] }), 'reload', 'otro proveedor: se relee');
  assert.equal(feed.apply({ ...base, running: false, reset: true, messages: [] }), 'reload', 'conversación reiniciada: se relee');
  assert.equal(feed.apply({ ...base, running: true, messages: [{ id: 7 }] }), 'reload', 'un mensaje que no se entiende no se aplica a medias');
});

test('los deltas del host se aplican sobre el último mensaje entero y uno perdido se descarta hasta el siguiente', () => {
  const feed = new ChatFeed(parsers);
  feed.load('a', chat());
  const v1 = { id: 'r2', role: 'assistant', status: 'streaming', parts: [{ type: 'text', text: 'Uno' }, { type: 'tool', id: 't', name: 'Bash', detail: 'ls', status: 'running' }] };
  // Sin base, un delta no se puede aplicar (la app se abrió a mitad de una respuesta).
  assert.equal(feed.apply({ ...base, running: true, messages: [], delta: { id: 'r2', from: 1, rev: 2, fields: { role: 'assistant', status: 'streaming' }, length: 1, parts: [{ i: 0, append: ' dos' }] } }), 'skipped');
  assert.equal(feed.apply({ ...base, running: true, revision: 1, messages: [v1] }), 'changed');
  const first = feed.get('a').messages.at(-1);
  // Añade texto a la parte 0, deja la 1 igual y crea la 2: el formato de `shared/chat-delta.mjs` del host.
  assert.equal(feed.apply({ ...base, running: true, messages: [], delta: { id: 'r2', from: 1, rev: 2, fields: { role: 'assistant', status: 'streaming' }, length: 3, parts: [{ i: 0, append: ' dos' }, { i: 2, part: { type: 'text', text: 'fin' } }] } }), 'changed');
  const second = feed.get('a').messages.at(-1);
  assert.deepEqual(second.parts, [{ type: 'text', text: 'Uno dos' }, { type: 'tool', id: 't', name: 'Bash', detail: 'ls', status: 'running' }, { type: 'text', text: 'fin' }]);
  assert.equal(second.parts[1], first.parts[1], 'la parte que el delta no toca es el mismo objeto');
  // Un delta que salta una revisión no encaja; el siguiente mensaje entero vuelve a dar base.
  assert.equal(feed.apply({ ...base, running: true, messages: [], delta: { id: 'r2', from: 3, rev: 4, fields: {}, length: 3, parts: [{ i: 2, append: '!' }] } }), 'skipped');
  assert.deepEqual(feed.get('a').messages.at(-1), second);
  assert.equal(feed.apply({ ...base, running: true, revision: 5, messages: [{ ...v1, parts: [{ type: 'text', text: 'Uno dos' }, v1.parts[1], { type: 'text', text: 'fin!' }] }] }), 'changed');
  assert.equal(feed.get('a').messages.at(-1).parts[0], second.parts[0], 'en un mensaje entero, la parte que dice lo mismo conserva su identidad');
  assert.equal(feed.apply({ ...base, running: true, messages: [], delta: { id: 'r2', from: 5, rev: 6, fields: { role: 'assistant', status: 'streaming' }, length: 3, parts: [{ i: 2, append: '?' }] } }), 'changed');
  assert.equal(feed.get('a').messages.at(-1).parts[2].text, 'fin!?');
  // Al terminar el turno las bases se olvidan: un delta tardío no resucita nada.
  assert.equal(feed.apply({ ...base, running: false, revision: 7, messages: [{ ...v1, status: 'done', parts: [{ type: 'text', text: 'Uno dos' }] }] }), 'changed');
  assert.equal(feed.apply({ ...base, running: true, messages: [], delta: { id: 'r2', from: 7, rev: 8, fields: {}, length: 1, parts: [{ i: 0, append: 'x' }] } }), 'skipped');
  assert.equal(feed.get('a').running, false);
});

test('una lectura completa conserva lo que sigue igual', () => {
  const feed = new ChatFeed(parsers);
  feed.load('a', chat());
  const before = feed.get('a');
  assert.equal(feed.load('a', chat()), false); assert.equal(feed.get('a'), before);
  const longer = chat(); longer.messages.push({ id: 'u2', role: 'user', parts: [{ type: 'text', text: 'más' }] }); longer.model = 'opus';
  assert.equal(feed.load('a', longer), true);
  assert.equal(feed.get('a').messages[0], before.messages[0]); assert.equal(feed.get('a').messages.length, 3); assert.equal(feed.get('a').model, 'opus');
});

test('un delta mal formado no encaja', () => {
  const message = { id: 'r', parts: [{ type: 'text', text: 'a' }] };
  assert.equal(applyMessageDelta(message, { id: 'otro', length: 1, parts: [] }), null);
  assert.equal(applyMessageDelta(message, { id: 'r', length: 2, parts: [] }), null, 'falta la parte nueva');
  assert.equal(applyMessageDelta(message, { id: 'r', length: 1, parts: [{ i: 3, append: 'x' }] }), null);
  assert.equal(applyMessageDelta({ id: 'r', parts: [{ type: 'tool' }] }, { id: 'r', length: 1, parts: [{ i: 0, append: 'x' }] }), null, 'no se añade texto a una parte sin texto');
  assert.deepEqual(applyMessageDelta({ id: 'r', parts: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }, { id: 'r', fields: { status: 'done' }, length: 1, parts: [] }), { status: 'done', id: 'r', parts: [{ type: 'text', text: 'a' }] });
});
