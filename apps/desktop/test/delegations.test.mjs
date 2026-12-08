import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { delegationPart, placeDelegations } = await loadModule('../src/renderer/data/delegations.ts');
const { toSession } = await loadModule('../src/renderer/data/session-adapter.ts');
const { SessionHost } = await loadModule('../src/main/session-host.ts');

const task = (fields = {}) => ({ goal: 'Corregir la suma', lane: 'direct', status: 'running', model: 'claude-code/sonnet', ...fields });
const message = (id, role, createdAt) => ({ id, role, parts: [{ type: 'text', text: id }], ...(createdAt ? { createdAt } : {}) });
const document = (messages, delegations) => ({ id: 's', title: 'Sesión', chat: { provider: 'claude', running: false, messages, queue: [] }, side: { ...(delegations ? { delegations } : {}) } });

test('la tarjeta sale de la tarea del harness; sin tarea no se inventa objetivo ni carril', () => {
  const run = { id: 'c1', taskId: 'task_1', status: 'running', model: 'claude-code/opus' };
  assert.deepEqual(delegationPart(run, task()), { type: 'delegation', id: 'c1', taskId: 'task_1', goal: 'Corregir la suma', lane: 'direct', model: 'claude-code/opus' });
  assert.equal(delegationPart({ ...run, model: undefined }, task()).model, 'claude-code/sonnet', 'sin modelo pedido vale el del contrato');
  assert.equal(delegationPart(run, task({ status: 'completed' })).outcome, 'completed');
  assert.equal(delegationPart(run, task({ status: 'blocked' })).outcome, 'blocked');
  assert.equal(delegationPart(run, task({ status: 'superseded' })).outcome, 'cancelled');
  assert.equal(delegationPart({ ...run, status: 'failed' }, task({ status: 'ready' })).outcome, 'blocked', 'el lanzamiento falló');
  // Un encargo anterior de la misma tarea no hereda cómo acabó el último.
  assert.equal(delegationPart(run, task({ status: 'completed' }), false).outcome, undefined);
  assert.deepEqual(delegationPart(run, undefined), { type: 'notice', text: 'Delegó en Phantom la tarea task_1; el harness no la lista ahora.' });
});

test('cada encargo va al turno en que se pidió', () => {
  const messages = [message('u1', 'user', '2026-12-07T10:00:00Z'), message('a1', 'assistant', '2026-12-07T10:00:01Z'), message('u2', 'user', '2026-12-07T11:00:00Z'), message('a2', 'assistant', '2026-12-07T11:00:01Z')];
  const delegations = [
    { id: 'c2', taskId: 'task_1', status: 'done', createdAt: '2026-12-07T11:05:00Z' },
    { id: 'c1', taskId: 'task_1', status: 'failed', createdAt: '2026-12-07T10:05:00Z' },
    { id: 'c0', taskId: 'task_0', status: 'done', createdAt: '2026-12-07T09:00:00Z' },
  ];
  const session = toSession(document(messages, delegations), undefined, id => id === 'task_1' ? task({ status: 'completed' }) : undefined);
  const kinds = session.messages.map(item => item.parts.map(part => part.type === 'delegation' ? `${part.id}:${part.outcome ?? '-'}` : part.type));
  // c0 es anterior a toda respuesta: va a la última; c1 falló al lanzar; c2 es el que completó la tarea.
  assert.deepEqual(kinds, [['text'], ['text', 'c1:blocked'], ['text'], ['text', 'notice', 'c2:completed']]);
  assert.equal(toSession(document(messages)).messages.every(item => item.parts.length === 1), true);
  assert.deepEqual(toSession(document(messages, [])).messages.map(item => item.parts.length), [1, 1, 1, 1]);
  // Sin respuestas en el hilo (conversación recién vaciada), el encargo no se pierde.
  const alone = placeDelegations([], document([], [delegations[0]]), () => task());
  assert.deepEqual(alone.map(item => [item.id, item.role, item.parts[0].type]), [['delegations:s', 'assistant', 'delegation']]);
});

test('el main agrupa por nodo de origen solo los `run` y no cruza la salida del controlador', async () => {
  const replies = { 'agent.traces.list': { items: [] }, 'providers.list': { providers: [] }, 'phantom.controllers': { observedAt: 'x', items: [
    { id: 'c1', taskId: 'task_1', action: 'run', status: 'running', createdAt: '2026-12-07T10:00:00Z', requestedModel: 'claude-code/opus', output: 'SECRETO', workspacePath: '/x', origin: { nodeId: 'n1', via: 'chat' } },
    { id: 'c2', taskId: 'task_2', action: 'verify', status: 'running', origin: { nodeId: 'n1' } },
    { id: 'c3', taskId: 'task_3', action: 'run', status: 'failed', error: 'sin motor' },
    { id: 'c4', taskId: 'task_4', action: 'run', status: 'done', origin: { nodeId: 'phantom:w', via: 'chat' } },
  ] } };
  let fail = false;
  const host = new SessionHost({ request: async method => { if (fail && method === 'phantom.controllers') throw new Error('Phantom no está disponible'); return replies[method]; } }, () => {});
  await host.observe('w', {});
  assert.deepEqual(host.side({ id: 'n1', title: '', data: {} }).delegations, [{ id: 'c1', taskId: 'task_1', status: 'running', createdAt: '2026-12-07T10:00:00Z', model: 'claude-code/opus' }]);
  assert.deepEqual(host.side({ id: 'n2', title: '', data: {} }).delegations, []);
  fail = true; await host.observe('w', {});
  assert.equal('delegations' in host.side({ id: 'n1', title: '', data: {} }), false, 'sin respuesta no se publica una lista vacía');
});
