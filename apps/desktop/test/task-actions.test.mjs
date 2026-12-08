import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, document, until } from './load.mjs';
const { offerTaskActions, amendReasonProblem } = await loadModule('../src/shared/task-actions.ts');
const { taskControlPayload } = await loadModule('../src/main/task-actions.ts');
const { toTaskRecord, cardChildren } = await loadModule('../src/main/task-record.ts');
const { WorkspaceController } = await loadModule('../src/main/workspace.ts');

const check = { name: 'c', kind: 'command', argv: ['node'], timeoutMs: 1000 };
const actions = fields => offerTaskActions(document('t', fields)).choices.map(choice => choice.action);
const primary = fields => offerTaskActions(document('t', fields)).choices.filter(choice => choice.primary).map(choice => choice.action);

test('la ficha ofrece la acción que pide el `next` de cada estado, con su motivo', () => {
  assert.deepEqual(actions({}), ['run', 'cancel']);
  assert.deepEqual(primary({}), ['run']);
  // Una tarea live la edita la sesión: no hay ejecutor que lanzar.
  assert.deepEqual(actions({ contract: { ...document('t').contract, lane: 'live' } }), ['cancel']);
  assert.deepEqual(actions({ status: 'running', controller: 'alive' }), ['stop']);
  assert.deepEqual(primary({ status: 'running', controller: 'gone' }), ['recover']);
  assert.deepEqual(actions({ status: 'verifying', controller: 'reused' }), ['recover']);
  assert.deepEqual(primary({ status: 'blocked', cause: 'budget', reason: 'Presupuesto de tokens agotado' }), ['amend']);
  assert.deepEqual(actions({ status: 'blocked', cause: 'budget', reason: 'Presupuesto de tokens agotado' }), ['amend', 'run', 'cancel']);
  // El tiempo no se amplía con amend: se dice y no se ofrece un botón que el host rechazaría.
  const time = offerTaskActions(document('t', { status: 'blocked', cause: 'budget', reason: 'Presupuesto de tiempo agotado' }));
  assert.deepEqual(time.choices.map(choice => choice.action), ['run', 'cancel']); assert.match(time.note, /timeoutMs/);
  for (const cause of ['work', 'provider', 'harness', 'unknown']) assert.deepEqual(primary({ status: 'blocked', cause }), ['run'], cause);
  // Corregir el contrato no va por el host: ninguna acción se marca como la del `next` y se explica.
  for (const cause of ['contract', 'judge']) {
    const offer = offerTaskActions(document('t', { status: 'blocked', cause }));
    assert.deepEqual(offer.choices.filter(choice => choice.primary), []); assert.match(offer.note, /revise/);
  }
  // Tras `phantom recover` la causa es `interrupted` (con un harness anterior a 0.11.0, `unknown`): manda el intento reconciliado, no la causa.
  const reconciled = { status: 'blocked', cause: 'interrupted', contract: { ...document('t').contract, checks: [check] }, run: { id: 'run_1', status: 'interrupted', evidence: [], recovery: { state: 'reconciled' } } };
  assert.deepEqual(primary(reconciled), ['verify']);
  assert.deepEqual(actions(reconciled), ['verify', 'run', 'cancel']);
  assert.deepEqual(primary({ ...reconciled, cause: 'unknown' }), ['verify'], 'harness anterior: misma oferta');
  assert.deepEqual(primary({ ...reconciled, cause: 'work', run: { id: 'run_2', status: 'failed', evidence: [], recoveryOf: 'run_1' } }), ['run'], 'ya verificada: lo siguiente es un intento nuevo');
  assert.deepEqual(primary({ ...reconciled, contract: document('t').contract }), ['run'], 'sin checks, verify no comprueba nada');
  assert.deepEqual(primary({ status: 'blocked', cause: 'interrupted' }), ['run']);
  for (const status of ['completed', 'cancelled', 'expired', 'superseded']) assert.deepEqual(actions({ status }), [], status);
  const child = offerTaskActions(document('t', { parentTaskId: 'card', status: 'blocked', cause: 'work' }));
  assert.deepEqual(child.choices, []); assert.match(child.note, /card/);
  for (const choice of offerTaskActions(document('t', { status: 'blocked', cause: 'budget' })).choices) assert.ok(choice.why.length > 10 && choice.label);
  assert.ok(offerTaskActions(document('t')).choices.find(choice => choice.action === 'cancel').confirm, 'cancelar pide confirmación');
  assert.ok(offerTaskActions(document('t', { status: 'running', controller: 'alive' })).choices[0].confirm, 'detener pide confirmación');
});

test('el main solo deja pasar una acción ofrecida y un motivo válido', () => {
  const blocked = document('t', { status: 'blocked', cause: 'budget', reason: 'Presupuesto de tokens agotado' });
  assert.deepEqual(taskControlPayload(document('t'), { action: 'cancel' }), { id: 't', action: 'cancel' });
  assert.deepEqual(taskControlPayload(blocked, { action: 'amend', reason: '  hace falta otra ronda  ' }), { id: 't', action: 'amend', reason: 'hace falta otra ronda' });
  assert.throws(() => taskControlPayload(blocked, { action: 'amend' }), /motivo/);
  assert.throws(() => taskControlPayload(blocked, { action: 'amend', reason: 'corto' }), /8 a 300/);
  assert.throws(() => taskControlPayload(blocked, { action: 'amend', reason: '--max-tokens 9999999' }), /guion/);
  assert.throws(() => taskControlPayload(blocked, { action: 'amend', reason: 'dos\nlíneas de motivo' }), /una sola línea/);
  assert.throws(() => taskControlPayload(document('t'), { action: 'cancel', reason: 'no lleva motivo' }), /no lleva motivo/);
  assert.throws(() => taskControlPayload(document('t', { status: 'completed' }), { action: 'cancel' }), /no admite/);
  assert.throws(() => taskControlPayload(document('t', { status: 'running', controller: 'alive' }), { action: 'recover' }), /no admite/);
  assert.throws(() => taskControlPayload(document('t'), { action: 'revise' }));
  assert.throws(() => taskControlPayload(document('t'), { action: 'cancel', model: 'otro' }));
  assert.equal(amendReasonProblem('un motivo suficiente'), undefined);
});

test('la orden llega a phantom.control del host con el proyecto abierto y sin campos de más', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-actions-')), socketPath = path.join(home, 'host.sock'), project = path.join(home, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', project]);
  execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'inicio'], { cwd: project });
  const calls = [], peers = new Set();
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const { id, method, payload } = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1);
        calls.push({ method, payload });
        const reply = method === 'workspace.open' ? { result: { id: 'w', name: 'repo', canonicalPath: payload.path, nodes: [] } }
          : method === 'state.get' ? { result: { workspaces: [{ id: 'w', name: 'repo', canonicalPath: project, nodes: [] }] } }
          : method === 'phantom.control' && payload.action === 'stop' ? { error: { message: 'No active controller owned by this host for that task' } }
          : { result: {} };
        socket.write(`${JSON.stringify({ id, ...reply })}\n`);
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const previous = process.env.PHANTOM_HOST_SOCKET; process.env.PHANTOM_HOST_SOCKET = socketPath;
  let state;
  const controller = new WorkspaceController(next => { state = next; }, async () => {});
  t.after(async () => {
    controller.close(); if (previous === undefined) delete process.env.PHANTOM_HOST_SOCKET; else process.env.PHANTOM_HOST_SOCKET = previous;
    for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true });
  });
  await controller.open(project);
  // Al conectar, el controlador reabre el proyecto pedido: la orden espera a que esté seleccionado.
  await until(() => state?.project && state.status.state === 'connected' && calls.some(call => call.method === 'state.get'));
  const blocked = document('task_1', { status: 'blocked', cause: 'budget', reason: 'Presupuesto de tokens agotado' });
  await controller.controlTask(taskControlPayload(blocked, { action: 'amend', reason: 'hace falta otra ronda' }));
  await controller.controlTask(taskControlPayload(blocked, { action: 'cancel' }));
  await controller.controlTask(taskControlPayload(document('task_2', { status: 'running', controller: 'gone' }), { action: 'recover' }));
  assert.deepEqual(calls.filter(call => call.method === 'phantom.control').map(call => call.payload), [
    { workspaceId: 'w', id: 'task_1', action: 'amend', reason: 'hace falta otra ronda' },
    { workspaceId: 'w', id: 'task_1', action: 'cancel' },
    { workspaceId: 'w', id: 'task_2', action: 'recover' },
  ]);
  // El rechazo del host llega tal cual: la ficha no finge que la tarea se detuvo.
  await assert.rejects(controller.controlTask(taskControlPayload(document('task_3', { status: 'running', controller: 'alive' }), { action: 'stop' })), /No active controller/);
});

test('la ficha de una card trae sus entregas hijas del último intento, en el orden del plan', () => {
  const budget = { timeoutMs: 1000, maxTurns: 2, maxTools: 2, maxRepairs: 0 };
  const base = { contractRevision: 1, createdAt: '2026-12-07T00:00:00Z' };
  const contract = (goal, extra = {}) => ({ goal, lane: 'direct', model: 'claude-code/sonnet', scope: ['a.txt'], checks: [check], dependencies: [], budget, ...extra });
  const child = (id, key, fields = {}) => document(id, { ...base, parentTaskId: 'card', childKey: key, contract: contract(`Entrega ${key}`), status: 'completed',
    run: { id: `run_${id}`, status: 'completed', startedAt: '2026-12-07T00:00:00Z', endedAt: '2026-12-07T00:01:00Z', turns: 1, tools: 1, tokensSpent: 10, evidence: [] }, ...fields });
  const card = document('card', { ...base, kind: 'card', status: 'blocked', cause: 'work', reason: 'Hijo b: Verificación fallida',
    contract: contract('Card con dos entregas', { lane: 'coordinated', coordination: { maxConcurrency: 2, children: [{ key: 'a', ...contract('Entrega a') }, { key: 'b', ...contract('Entrega b') }] } }),
    run: { id: 'run_card', status: 'failed', startedAt: '2026-12-07T00:00:00Z', turns: 0, tools: 0, childTokens: { run_b: 10, run_a: 10 }, evidence: [],
      children: [{ key: 'b', taskId: 'b2', runId: 'run_b2' }, { key: 'a', taskId: 'a1', runId: 'run_a1' }],
      result: { childStates: [{ key: 'a', taskId: 'a1', status: 'completed', reason: null, runId: 'run_a1' }, { key: 'b', taskId: 'b2', status: 'blocked', reason: 'Verificación fallida', runId: 'run_b2' }] } } });
  const all = [child('b2', 'b', { status: 'blocked', cause: 'work' }), child('b1', 'b'), child('a1', 'a'), document('ajena', { ...base, parentTaskId: 'otra' }), card];
  assert.deepEqual(cardChildren(card, all).map(task => task.id), ['a1', 'b2'], 'el hijo de un intento anterior (b1) no entra');
  const record = toTaskRecord(card, all);
  assert.equal(record.kind, 'card');
  assert.deepEqual(record.children.map(item => [item.id, item.childKey, item.status, item.parentTaskId]), [['a1', 'a', 'completed', 'card'], ['b2', 'b', 'blocked', 'card']]);
  assert.equal(record.contract.coordination.children.length, 2);
  assert.equal(record.run.result.childStates[1].status, 'blocked');
  // Sin intento, los hijos son las tareas que la nombran como padre; una tarea directa no lleva hijos.
  assert.deepEqual(cardChildren({ ...card, run: null }, all).map(task => task.id), ['a1', 'b1', 'b2']);
  assert.equal(toTaskRecord(all[2], all).children, undefined);
  assert.deepEqual(toTaskRecord(card, [card]).children, [], 'un hijo que no está en la colección no se inventa');
});
