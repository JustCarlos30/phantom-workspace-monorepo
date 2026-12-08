import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { createTerminalStream } = await loadModule('../src/renderer/data/terminal-stream.ts');

/** Una vista de mentira: la pantalla es el texto acumulado; `attach` se resuelve cuando la prueba lo decide. */
function boot(options = {}) {
  const view = { screen: '', statuses: [], errors: [], attaches: [], detached: 0, ready: 0, listener: undefined };
  const stream = createTerminalStream({
    nodeId: 'n1',
    attach: () => new Promise((resolve, reject) => view.attaches.push({ resolve, reject })),
    detach: () => { view.detached++; },
    subscribe: listener => { view.listener = listener; return () => { view.listener = undefined; }; },
    replace: async data => { view.screen = data; }, write: async data => { view.screen += data; },
    onStatus: status => view.statuses.push(status), onError: message => { if (message) view.errors.push(message); }, onReady: () => { view.ready++; },
    ...options,
  });
  const output = (seq, data = `[${seq}]`, sessionId = 's1', nodeId = 'n1') => view.listener?.({ type: 'output', nodeId, sessionId, seq, data });
  const attachment = (fields = {}) => ({ sessionId: 's1', data: 'captura', seq: 5, cols: 80, rows: 24, process: 'running', truncated: false, ...fields });
  return { view, stream, output, attachment };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test('la salida que llega durante la captura se aplica después, en orden y sin repetir', async () => {
  const { view, stream, output, attachment } = boot();
  void stream.start();
  assert.deepEqual(view.statuses, ['connecting']);
  assert.equal(stream.canWrite(), false);
  output(7); output(6); output(5, 'ya incluida'); output(4, 'vieja');
  view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  assert.equal(view.screen, 'captura[6][7]');
  assert.deepEqual(view.statuses, ['connecting', 'running']);
  assert.equal(stream.canWrite(), true);
  output(8); output(8, 'repetida'); output(9, 'de otra', 's1', 'n2');
  await settle();
  assert.equal(view.screen, 'captura[6][7][8]');
});

test('un hueco en la secuencia vuelve a pedir la captura sin tapar la pantalla', async () => {
  const { view, stream, output, attachment } = boot();
  void stream.start(); view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  output(9);
  await until(() => view.attaches.length === 2);
  assert.equal(stream.canWrite(), true, 'mientras llega la captura nueva se puede seguir tecleando');
  view.attaches[1].resolve(attachment({ data: 'captura nueva', seq: 9 }));
  await until(() => view.ready === 2);
  assert.equal(view.screen, 'captura nueva');
  assert.deepEqual(view.statuses, ['connecting', 'running', 'running']);
});

test('el host avisa de que soltó salida (resync): se vuelve a pedir la captura', async () => {
  const { view, stream, attachment } = boot();
  void stream.start(); view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  view.listener({ type: 'resync', nodeId: 'n1', sessionId: 's1', seq: 40 });
  await until(() => view.attaches.length === 2);
  // La captura que llega es anterior al corte: se pide otra.
  view.attaches[1].resolve(attachment({ seq: 30 }));
  await until(() => view.attaches.length === 3);
  view.attaches[2].resolve(attachment({ data: 'al día', seq: 41 }));
  await until(() => view.ready === 3);
  assert.equal(view.screen, 'al día');
});

test('el fin del proceso se dice y deja de aceptar teclas, también si llega durante la captura', async () => {
  const { view, stream, attachment } = boot();
  void stream.start();
  view.listener({ type: 'exit', nodeId: 'n1', sessionId: 's1', exitCode: 0 });
  view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  assert.deepEqual(view.statuses, ['connecting', 'exited']);
  assert.equal(stream.canWrite(), false);
  const late = boot();
  void late.stream.start(); late.view.attaches[0].resolve(late.attachment({ process: 'lost' }));
  await until(() => late.view.ready === 1);
  assert.deepEqual(late.view.statuses, ['connecting', 'lost']);
  assert.equal(late.stream.canWrite(), false);
});

test('sin host la pantalla se conserva; al volver se reconecta sola', async () => {
  const { view, stream, output, attachment } = boot();
  void stream.start(); view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  view.listener({ type: 'connection', connected: false });
  assert.equal(view.statuses.at(-1), 'offline');
  assert.equal(stream.canWrite(), false);
  output(6); await settle();
  assert.equal(view.screen, 'captura', 'lo que llegue sin enlace no se pinta');
  view.listener({ type: 'connection', connected: true });
  await until(() => view.attaches.length === 2);
  view.attaches[1].resolve(attachment({ data: 'tras el reinicio', seq: 0, process: 'lost' }));
  await until(() => view.ready === 2);
  assert.deepEqual([view.screen, view.statuses.at(-1)], ['tras el reinicio', 'lost']);
});

test('si la captura falla se dice por qué y se puede reintentar', async () => {
  const { view, stream, output, attachment } = boot();
  void stream.start(); view.attaches[0].reject(new Error('Sesión no encontrada'));
  await until(() => view.errors.length === 1);
  assert.deepEqual([view.statuses.at(-1), view.errors[0]], ['lost', 'Sesión no encontrada']);
  output(6); // una vista fallida no acumula salida
  void stream.retry(); view.attaches[1].resolve(attachment());
  await until(() => view.ready === 1);
  assert.equal(view.screen, 'captura');
});

test('demasiada salida pendiente no se acumula: se vuelve a una captura acotada', async () => {
  const { view, stream, output, attachment } = boot({ maxBytes: 10, write: () => new Promise(() => {}) });
  void stream.start(); view.attaches[0].resolve(attachment());
  await until(() => view.ready === 1);
  output(6, '123456'); output(7, '123456');
  await until(() => view.attaches.length === 2);
});

test('al desmontar se suelta todo y una captura tardía no pinta', async () => {
  const { view, stream, attachment } = boot();
  void stream.start(); stream.dispose(); stream.dispose();
  assert.deepEqual([view.detached, view.listener], [1, undefined]);
  view.attaches[0].resolve(attachment()); await settle();
  assert.deepEqual([view.screen, view.ready], ['', 0]);
});
