import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { CoordinatorController, coordinatorNode, preamble, summaryOf, CONSOLIDATE_PROMPT } = await loadModule('../src/main/coordinator.ts');
const { parseChat } = await loadModule('../src/main/workspace.ts');
const { contextOf, COMPACT_AT } = await loadModule('../src/shared/coordinator.ts');

const project = { id: 'p1', name: 'Proyecto', path: '/repos/proyecto', branch: 'main' };
const text = message => message.parts.map(part => part.text ?? '').join('');

/** Host mínimo con la semántica real de chat: un turno a la vez, cola en orden, `chat.clear` olvida el hilo. */
function fakeHost(answer) {
  const host = { calls: [], messages: [], queue: [], running: false, meta: {}, controller: undefined, seq: 0 };
  const start = message => {
    host.running = true;
    host.messages.push({ id: `u${++host.seq}`, role: 'user', status: 'done', parts: [{ type: 'text', text: message }] }, { id: `a${host.seq}`, role: 'assistant', status: 'streaming', parts: [] });
  };
  /** Termina el turno en curso con lo que el «agente» responde y el uso de contexto que reporta el motor. */
  host.finish = (usage) => {
    const reply = host.messages.at(-1), asked = text(host.messages.at(-2));
    const said = answer(asked);
    reply.parts = said === null ? [] : [{ type: 'text', text: said }]; reply.status = said === null ? 'error' : 'done';
    host.running = false; if (usage) host.meta = { ...host.meta, ...usage };
    if (host.queue.length) start(host.queue.shift().text);
    host.controller?.event({ type: 'chat.update', workspaceId: 'p1', nodeId: 'phantom:p1' });
  };
  host.request = async (method, payload = {}) => {
    host.calls.push([method, payload.text ?? payload.requestId ?? null]);
    assert.equal(payload.workspaceId, 'p1'); assert.equal(payload.nodeId, 'phantom:p1');
    if (method === 'chat.get') return structuredClone({ provider: 'claude', running: host.running, mode: 'ask', meta: host.meta, messages: host.messages, queue: host.queue });
    if (method === 'chat.send') { if (host.running) host.queue.push({ id: `q${++host.seq}`, text: payload.text }); else start(payload.text); return { ok: true }; }
    if (method === 'chat.clear') { assert.equal(host.running, false, 'el host rechaza reiniciar con un turno vivo'); host.messages = []; host.queue = []; host.meta = {}; return { ok: true }; }
    if (method === 'chat.configure') { host.configured = [...(host.configured ?? []), payload.model]; host.providers = [...(host.providers ?? []), payload.provider]; return { ok: true }; }
    if (method === 'chat.permission.answer' || method === 'chat.stop') return { ok: true };
    throw new Error(`RPC inesperado ${method}`);
  };
  return host;
}
function boot(answer, options = {}) {
  const host = fakeHost(answer), published = [];
  const controller = new CoordinatorController(host, snapshot => published.push(snapshot), { parseChat, pollMs: 5, turnTimeoutMs: 400, ...options });
  host.controller = controller;
  return { host, controller, published, sends: () => host.calls.filter(([method]) => method === 'chat.send').map(([, sent]) => sent) };
}
const FULL = { contextTokens: 170_000, contextWindow: 200_000, model: 'sonnet' };

test('el coordinador es la conversación principal del proyecto en el host y dice cuándo no está conectado', async () => {
  const { controller, published, host } = boot(() => 'ok');
  assert.equal(coordinatorNode('p1'), 'phantom:p1');
  assert.equal(controller.snapshot().phase, 'off');
  await assert.rejects(controller.send('hola'), /Abre un proyecto/);
  controller.setProject(project);
  assert.equal(published.at(-1).message, 'El host no está conectado');
  await assert.rejects(controller.send('hola'), /host no está conectado/);
  controller.connection(true);
  await until(() => published.at(-1).phase === 'idle');
  assert.deepEqual(published.at(-1).chat.messages, []);
  assert.equal(published.at(-1).context, undefined, 'sin dato del motor no se inventa un uso de contexto');
  controller.connection(false, 'Host desconectado');
  assert.deepEqual([published.at(-1).phase, published.at(-1).message, published.at(-1).chat], ['off', 'Host desconectado', null]);
  assert.deepEqual(host.calls.filter(([method]) => method !== 'chat.get'), [], 'conectar no envía nada por su cuenta');
  controller.close();
});

test('el primer mensaje de un hilo lleva las reglas, la memoria MCP y el catálogo de órdenes; los siguientes no', async () => {
  const { controller, host, sends, published } = boot(() => 'Entendido.');
  controller.setProject(project); controller.connection(true);
  await controller.send('¿Qué me espera?');
  assert.equal(published.at(-1).phase, 'running');
  const [first] = sends();
  assert.ok(first.startsWith(preamble(project)) && first.endsWith('\n\n¿Qué me espera?'));
  for (const needle of ['mcp__phantom__context', 'mcp__phantom__memory_add', 'workspace = "/repos/proyecto"', '```phantom-mesa', '- session.close: cierra una sesión (id) · con su sí', 'No guardes bitácoras'])
    assert.ok(first.includes(needle), needle);
  host.finish({ contextTokens: 20_000, contextWindow: 200_000 });
  await until(() => published.at(-1).phase === 'idle');
  assert.deepEqual(published.at(-1).context, { tokens: 20_000, window: 200_000, ratio: 0.1 });
  await controller.send('Sigue');
  assert.equal(sends()[1], 'Sigue');
  assert.deepEqual(host.configured, ['haiku'], 'solo el primer mensaje fija el modelo de la isla');
  controller.close();
});

test('al pasar el umbral guarda en memoria, resume, reinicia el hilo y arranca con el resumen', async () => {
  const { controller, host, sends, published } = boot(asked => asked.includes('se va a reiniciar')
    ? 'Guardé la decisión con la clave coordinador.despliegue.\n<resumen-hilo>\nObjetivo: publicar la 1.2. Pendiente: sesión s1.\n</resumen-hilo>'
    : asked.includes('el hilo anterior se reinició') ? 'Listo' : 'Hecho.');
  controller.setProject(project); controller.connection(true);
  await controller.send('Prepara el despliegue');
  host.finish(FULL);
  await until(() => published.some(snapshot => snapshot.phase === 'compacting'));
  assert.equal(sends()[1], CONSOLIDATE_PROMPT);
  assert.match(CONSOLIDATE_PROMPT, /memory_add o memory_edit/);
  await until(() => host.messages.length === 4 && host.running);
  assert.ok(!host.calls.some(([method]) => method === 'chat.clear'), 'el hilo no se toca hasta tener el resumen');
  host.finish();
  await until(() => controller.snapshot().compactions === 1 && controller.snapshot().phase === 'running');
  const order = host.calls.filter(([method]) => method !== 'chat.get' && method !== 'chat.configure').map(([method]) => method);
  assert.deepEqual(order, ['chat.send', 'chat.send', 'chat.clear', 'chat.send']);
  assert.deepEqual(host.configured, ['haiku', 'haiku'], 'el hilo reiniciado vuelve a Haiku');
  const restart = sends()[2];
  assert.ok(restart.startsWith(preamble(project)), 'el hilo nuevo vuelve a traer las reglas');
  assert.match(restart, /<resumen-hilo>\nObjetivo: publicar la 1\.2\. Pendiente: sesión s1\.\n<\/resumen-hilo>/);
  assert.equal(host.messages.length, 2, 'el hilo del host empieza de cero con el resumen dentro');
  // Lo que Carlos escribe mientras tanto espera su turno en la cola del host, sin otro preámbulo.
  await controller.send('¿Y ahora?');
  assert.equal(sends()[3], '¿Y ahora?');
  host.finish({ contextTokens: 9_000, contextWindow: 200_000 }); host.finish({ contextTokens: 9_500, contextWindow: 200_000 });
  await until(() => controller.snapshot().phase === 'idle');
  assert.equal(controller.snapshot().compactions, 1, 'con el contexto bajo no vuelve a compactar');
  assert.equal(controller.snapshot().compactionError, undefined);
  controller.close();
});

test('sin resumen no se reinicia nada: el hilo queda entero y el fallo se dice', async () => {
  const { controller, host, published } = boot(asked => asked.includes('se va a reiniciar') ? 'No pude resumir.' : 'Hecho.');
  controller.setProject(project); controller.connection(true);
  await controller.send('Trabajo largo');
  host.finish(FULL);
  await until(() => host.messages.length === 4 && host.running);
  host.finish();
  await until(() => controller.snapshot().compactionError !== undefined && controller.snapshot().phase === 'idle');
  assert.equal(controller.snapshot().compactionError, 'El agente no entregó el resumen pedido');
  assert.ok(!host.calls.some(([method]) => method === 'chat.clear'));
  assert.equal(host.messages.length, 4); assert.equal(controller.snapshot().compactions, 0);
  assert.equal(published.at(-1).chat.messages.length, 4);
  controller.close();
});

test('un turno de resumen fallido o que no termina tampoco borra el hilo', async () => {
  const failed = boot(asked => asked.includes('se va a reiniciar') ? null : 'Hecho.');
  failed.controller.setProject(project); failed.controller.connection(true);
  await failed.controller.send('a'); failed.host.finish(FULL);
  await until(() => failed.host.messages.length === 4 && failed.host.running);
  failed.host.finish();
  await until(() => failed.controller.snapshot().compactionError !== undefined);
  assert.equal(failed.controller.snapshot().compactionError, 'El turno de resumen no terminó bien');
  failed.controller.close();

  const stuck = boot(() => 'Hecho.', { turnTimeoutMs: 40 });
  stuck.controller.setProject(project); stuck.controller.connection(true);
  await stuck.controller.send('a'); stuck.host.finish(FULL);
  await until(() => stuck.controller.snapshot().compactionError !== undefined);
  assert.equal(stuck.controller.snapshot().compactionError, 'El agente no terminó el resumen a tiempo');
  assert.ok(!stuck.host.calls.some(([method]) => method === 'chat.clear'));
  stuck.controller.close();
});

test('abrir la app con el hilo lleno no gasta un turno; compacta antes del siguiente pedido', async () => {
  const { controller, host, sends } = boot(asked => asked.includes('se va a reiniciar') ? '<resumen-hilo>Estado previo.</resumen-hilo>' : 'Listo');
  host.messages = [{ id: 'u0', role: 'user', status: 'done', parts: [{ type: 'text', text: 'viejo' }] }, { id: 'a0', role: 'assistant', status: 'done', parts: [{ type: 'text', text: 'respuesta' }] }];
  host.meta = FULL;
  controller.setProject(project); controller.connection(true);
  await until(() => controller.snapshot().phase === 'idle');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(sends(), []);
  assert.equal(controller.snapshot().context.ratio, 0.85);
  const sending = controller.send('Nuevo pedido');
  await until(() => host.running); host.finish();
  await sending;
  assert.deepEqual(sends().map(sent => sent === CONSOLIDATE_PROMPT ? 'consolidar' : sent.includes('<resumen-hilo>\nEstado previo.') ? 'reinicio' : sent), ['consolidar', 'reinicio', 'Nuevo pedido']);
  controller.close();
});

test('el umbral sale del uso que reporta el motor; sin ventana conocida solo cuenta el tope de contexto', async () => {
  assert.equal(COMPACT_AT, 0.8);
  assert.equal(contextOf({ contextTokens: 190_000 }), undefined);
  assert.equal(contextOf({ contextTokens: 0, contextWindow: 200_000 }), undefined);
  assert.equal(contextOf({ contextTokens: 300_000, contextWindow: 200_000 }).ratio, 1);
  assert.equal(summaryOf('texto sin marcas'), undefined);
  assert.equal(summaryOf('<resumen-hilo>   </resumen-hilo>'), undefined);
  const { controller, host, sends } = boot(() => 'Hecho.');
  controller.setProject(project); controller.connection(true);
  await controller.send('a'); host.finish({ contextTokens: 100_000 });
  await until(() => controller.snapshot().phase === 'idle');
  await controller.send('b');
  assert.deepEqual(sends().slice(1), ['b'], 'sin ventana y bajo el tope no compacta');
  controller.close();
});

test('pasar el tope de 140k compacta aunque la ventana grande no llegue al 80 %', async () => {
  const { controller, host, sends, published } = boot(asked => asked.includes('se va a reiniciar') ? '<resumen-hilo>\nSigue con s1.\n</resumen-hilo>' : 'Hecho.');
  controller.setProject(project); controller.connection(true);
  await controller.send('a');
  host.finish({ contextTokens: 150_000, contextWindow: 1_000_000 });
  await until(() => published.some(snapshot => snapshot.phase === 'compacting'));
  assert.equal(sends()[1], CONSOLIDATE_PROMPT);
  controller.close();
});

test('cambiar de proyecto cambia de conversación y no arrastra el estado de la anterior', async () => {
  const { controller, host, published } = boot(() => 'ok');
  controller.setProject(project); controller.connection(true);
  await until(() => published.at(-1).phase === 'idle');
  host.request = async (method, payload) => { assert.equal(payload.nodeId, 'phantom:p2'); if (method === 'chat.get') throw new Error('Chat card not found'); return { ok: true }; };
  controller.setProject({ ...project, id: 'p2', name: 'Otro', path: '/repos/otro' });
  await until(() => published.at(-1).phase === 'off');
  assert.match(published.at(-1).message, /no está disponible en este host: Chat card not found/);
  assert.equal(published.at(-1).projectId, 'p2'); assert.equal(published.at(-1).chat, null);
  await assert.rejects(controller.send('hola'), /Chat card not found/);
  controller.close();
});

test('motor de la isla: el del configurador (OpenCode con un modelo de OpenRouter) y, si no se puede leer, Claude Haiku', async () => {
  const { controller, host } = boot(() => 'Listo.', { engine: async () => ({ provider: 'opencode', model: 'openrouter/google/gemini-3.1-flash-lite' }) });
  controller.setProject(project); controller.connection(true);
  await controller.send('Hola');
  assert.deepEqual([host.providers, host.configured], [['opencode'], ['openrouter/google/gemini-3.1-flash-lite']]);
  controller.close();
  const broken = boot(() => 'Listo.', { engine: async () => { throw new Error('perfil ilegible'); } });
  broken.controller.setProject(project); broken.controller.connection(true);
  await broken.controller.send('Hola');
  assert.deepEqual([broken.host.providers, broken.host.configured], [['claude'], ['haiku']], 'sin configurador legible, lo de siempre');
  broken.controller.close();
});
