import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';
const { createCoordinatorDesk } = await loadModule('../src/renderer/coordinator/conversation.ts');
const { historyTurns } = await loadModule('../src/renderer/coordinator/history.ts');
const { createOutcomeLedger } = await loadModule('../src/renderer/coordinator/outcomes.ts');
const { preamble, restartMessage, CONSOLIDATE_PROMPT } = await loadModule('../src/main/coordinator.ts');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const user = (id, text) => ({ id, role: 'user', status: 'done', parts: [{ type: 'text', text }] });
const reply = (id, text, status = 'done') => ({ id, role: 'assistant', status, parts: [{ type: 'text', text }] });
const orders = list => '```phantom-mesa\n' + JSON.stringify({ orders: list }) + '\n```';
const project = { name: 'Proyecto', path: '/p' };
const desk = (turn, text) => `<mesa-estado turno="${turn}">\n{"sesiones":[]}\n</mesa-estado>\n\n${text}`;

test('el historial sale del hilo del host: lo que escribió Carlos y lo que respondió Phantom, sin protocolo', () => {
  const chat = { provider: 'claude', running: false, queue: [], messages: [
    user('u1', `${preamble(project)}\n\n${desk('a', 'Prepara el despliegue')}`),
    reply('a1', `Abro una sesión.\n\n${orders([{ do: 'session.new', title: 'Plan' }])}`),
    user('u2', desk('b', 'Cierra todo')),
    reply('a2', `${orders([{ do: 'view.fit' }, { do: 'view.fit' }])}`),
    user('u3', desk('c', 'Sigue')), reply('a3', 'A medias', 'stopped'),
    user('u4', desk('d', 'Otra')), reply('a4', 'Escribiendo…', 'streaming'),
  ] };
  assert.deepEqual(historyTurns(chat), [
    { id: 'h-u1', role: 'user', text: 'Prepara el despliegue' },
    { id: 'h-a1', role: 'phantom', text: 'Abro una sesión.\n\nPidió una orden de mesa.' },
    { id: 'h-u2', role: 'user', text: 'Cierra todo' },
    { id: 'h-a2', role: 'phantom', text: 'Pidió 2 órdenes de mesa.' },
    { id: 'h-u3', role: 'user', text: 'Sigue' },
    { id: 'h-a3', role: 'phantom', text: 'A medias\n\nLa respuesta se detuvo.' },
    { id: 'h-u4', role: 'user', text: 'Otra' },
  ]);
  assert.deepEqual(historyTurns(null), []);
});

test('el historial omite los turnos automáticos de la compactación y su respuesta', () => {
  const chat = { provider: 'claude', running: false, queue: [], messages: [
    user('u1', restartMessage(project, 'Carlos pidió el despliegue.')), reply('a1', 'Listo'),
    user('u2', desk('a', 'Sigue con el despliegue')), reply('a2', 'Sigo.'),
    user('u3', CONSOLIDATE_PROMPT), reply('a3', '<resumen-hilo>\nx\n</resumen-hilo>'),
  ] };
  assert.deepEqual(historyTurns(chat).map(turn => turn.text), ['Sigue con el despliegue', 'Sigo.']);
});

test('el registro cuenta cada resultado una vez por cambio y olvida lo final ya contado', () => {
  const ledger = createOutcomeLedger();
  const made = ledger.add('p', 't1', 'running', { do: 'view.fit' });
  const waits = ledger.add('p', 't1', 'approval', { do: 'session.close', id: 's1' });
  ledger.add('otro', 't9', 'done', { do: 'view.fit' });
  ledger.add('p', 't1', 'invalid', undefined, 'Orden desconocida: shell.run');
  made.set('done');
  const first = ledger.pending('p');
  assert.deepEqual(first.rows, [
    { turno: 't1', orden: { do: 'view.fit' }, resultado: 'hecha' },
    { turno: 't1', orden: { do: 'session.close', id: 's1' }, resultado: 'espera el sí de Carlos: no se ha hecho' },
    { turno: 't1', resultado: 'no se ejecutó: Orden desconocida: shell.run' },
  ]);
  assert.deepEqual(ledger.pending('p').rows, first.rows, 'sin confirmar el envío, sigue pendiente de contar');
  first.confirm();
  assert.deepEqual(ledger.pending('p').rows, [], 'lo contado no se repite');
  assert.equal(ledger.size(), 2, 'queda la que espera el sí y la del otro proyecto');
  waits.set('error', 'El host rechazó la operación');
  const second = ledger.pending('p');
  assert.deepEqual(second.rows, [{ turno: 't1', orden: { do: 'session.close', id: 's1' }, resultado: 'falló: El host rechazó la operación' }]);
  second.confirm();
  assert.equal(ledger.size(), 1);
  assert.deepEqual(ledger.pending('otro').rows.map(row => row.resultado), ['hecha']);
});

function fakeBridge() {
  let revision = 1, listener = () => {};
  let snapshot = { revision, compactions: 0, projectId: 'p', phase: 'idle', chat: { provider: 'claude', running: false, messages: [], queue: [] } };
  const bridge = { sent: [], stops: 0, failSend: undefined,
    coordinator: {
      snapshot: async () => snapshot, onUpdate: fn => { listener = fn; return () => {}; },
      send: async text => { if (bridge.failSend) throw new Error(bridge.failSend); bridge.sent.push(text); snapshot = { ...snapshot, revision: ++revision, phase: 'running', chat: { provider: 'claude', running: true, queue: [], messages: [user(`u${revision}`, text)] } }; },
      stop: async () => { bridge.stops += 1; snapshot = { ...snapshot, revision: ++revision, phase: 'idle', chat: { ...snapshot.chat, running: false } }; },
      reset: async () => {}, permission: async () => {}, question: async () => {},
    },
    attention: { snapshot: async () => null, onUpdate: () => () => {} },
    workspace: { openProject: async () => {} },
    answer(text) { snapshot = { ...snapshot, revision: ++revision, phase: 'idle', chat: { ...snapshot.chat, running: false, messages: [...snapshot.chat.messages, reply(`a${revision}`, text)] } }; listener(snapshot); },
  };
  return bridge;
}
function mesaPort() {
  const port = { state: () => ({ project: { id: 'p', name: 'Proyecto', branch: 'main' }, sessions: [{ id: 's1', title: 'Login', agent: 'claude', state: 'Trabajando' }, { id: 'rota', title: 'Rota', agent: 'claude', state: 'En reposo' }], tasks: [], spaces: [] }) };
  for (const name of ['fit', 'flyTo', 'openSession', 'newSession', 'openTask', 'openReview', 'goToSpace', 'switchProject', 'sendTo', 'stopSession']) port[name] = async () => {};
  port.closeSession = async id => { if (id === 'rota') throw new Error('El host rechazó la operación'); };
  return port;
}
function sink() {
  const events = [], steps = [];
  return { events, steps, reply: { open: () => {}, step: (index, step) => { steps[index] = step; }, settle: (index, outcome) => events.push(['settle', index, outcome]), close: text => events.push(['close', text]) } };
}
const blockOf = sent => JSON.parse(/<mesa-estado turno="[^"]*">\n(.*)\n<\/mesa-estado>/.exec(sent)[1]);
const turnOf = sent => /turno="([^"]+)"/.exec(sent)[1];

test('el siguiente pedido lleva el resultado real de cada orden: hecha, fallida, rechazada, en espera y no válida', async () => {
  const bridge = fakeBridge(), desk = createCoordinatorDesk(bridge), out = sink();
  desk.attach(mesaPort()); await tick();
  desk.ask('ordena la mesa', out.reply); await tick(); await tick();
  assert.equal(blockOf(bridge.sent[0]).resultadosDeOrdenes, undefined, 'sin órdenes anteriores no hay nada que contar');
  const turn = turnOf(bridge.sent[0]);
  bridge.answer(`Voy.\n\n${orders([{ do: 'view.fit' }, { do: 'session.close', id: 'rota' }, { do: 'session.close', id: 's1' }, { do: 'session.stop', id: 's1' }, { do: 'session.open', id: 'no-existe' }, { do: 'shell.run' }])}`);
  // La mesa hace lo suyo: ejecuta la automática, Carlos aprueba una (que falla), rechaza otra y deja una sin contestar.
  await out.steps[0].run();
  await assert.rejects(out.steps[1].run(), /rechazó/);
  out.steps[2].reject();
  // `session.open` con un id que no está en la mesa falla al ejecutarse, no al planearse.
  await assert.rejects(out.steps[4].run(), /no está en la mesa/);

  const next = sink(); desk.ask('¿cómo quedó?', next.reply); await tick(); await tick();
  assert.deepEqual(blockOf(bridge.sent[1]).resultadosDeOrdenes, [
    { turno: turn, resultado: 'no se ejecutó: Orden desconocida: shell.run' },
    { turno: turn, orden: { do: 'view.fit' }, resultado: 'hecha' },
    { turno: turn, orden: { do: 'session.close', id: 'rota' }, resultado: 'falló: El host rechazó la operación' },
    { turno: turn, orden: { do: 'session.close', id: 's1' }, resultado: 'Carlos la rechazó: no se hizo' },
    { turno: turn, orden: { do: 'session.stop', id: 's1' }, resultado: 'espera el sí de Carlos: no se ha hecho' },
    { turno: turn, orden: { do: 'session.open', id: 'no-existe' }, resultado: 'falló: Esa sesión no está en la mesa' },
  ]);
  bridge.answer('Entendido.');

  // Lo ya contado no se repite; la que esperaba el sí se cuenta otra vez cuando por fin se hace.
  await out.steps[3].run();
  const third = sink(); desk.ask('¿y ahora?', third.reply); await tick(); await tick();
  assert.deepEqual(blockOf(bridge.sent[2]).resultadosDeOrdenes, [{ turno: turn, orden: { do: 'session.stop', id: 's1' }, resultado: 'hecha' }]);
});

test('un envío que falla no da por contados los resultados: viajan en el siguiente', async () => {
  const bridge = fakeBridge(), desk = createCoordinatorDesk(bridge), out = sink();
  desk.attach(mesaPort()); await tick();
  desk.ask('ajusta', out.reply); await tick(); await tick();
  bridge.answer(orders([{ do: 'view.fit' }]));
  await out.steps[0].run();
  bridge.failSend = 'El host no está conectado';
  desk.ask('uno', sink().reply); await tick(); await tick();
  bridge.failSend = undefined;
  desk.ask('dos', sink().reply); await tick(); await tick();
  assert.deepEqual(blockOf(bridge.sent[1]).resultadosDeOrdenes.map(row => row.resultado), ['hecha']);
});

test('detener cierra el pedido aunque el host no llegara a crear la respuesta', async () => {
  const bridge = fakeBridge(), desk = createCoordinatorDesk(bridge), out = sink();
  desk.attach(mesaPort()); await tick();
  desk.ask('algo largo', out.reply); await tick(); await tick();
  assert.deepEqual(out.events, [], 'mientras corre, el pedido sigue abierto');
  await desk.stop();
  assert.equal(bridge.stops, 1);
  assert.deepEqual(out.events, [['close', 'Phantom se detuvo antes de responder.']]);
});

test('el preámbulo explica al agente dónde llegan los resultados de sus órdenes', () => {
  assert.match(preamble(project), /resultadosDeOrdenes/);
});
