import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';

const shared = await loadModule('../src/shared/canvas-objects.ts');
const host = await loadModule('../src/main/canvas-objects.ts');
const { createMemoryObjects } = await loadModule('../src/renderer/data/objects.ts');
const model = await loadModule('../src/renderer/mesa/objects/model.ts');

const NOW = '2026-12-07T10:00:00.000Z';
const box = { x: 40, y: 60, width: 360, height: 420 };
const note = (fields = {}) => ({ id: 'n1', kind: 'note', ...box, markdown: '# Plan\nuno', version: 1, ...fields });
const image = (fields = {}) => ({ id: 'i1', kind: 'image', ...box, title: 'Captura', mime: 'image/png', origin: 'pasted', version: 1, path: '/refs/w/0123456789abcdef0123456789abcdef.png', ...fields });
const session = (fields = {}) => ({ id: 's1', title: 'Sesión', messages: [], queue: [], ...fields });
const said = (id, text) => ({ id, role: 'user', parts: [{ type: 'text', text }] });
const LOCAL = { sent: new Set(), failed: new Map() };

test('un cambio de contenido sube la versión; mover, cerrar o colgar no', () => {
  const moved = shared.applyObjectPatch(note(), { x: 100, hidden: true, owner: 's1', via: 'drop' }, NOW);
  assert.equal(moved.version, 1);
  assert.deepEqual([moved.x, moved.hidden, moved.owner, moved.via], [100, true, 's1', 'drop']);
  const edited = shared.applyObjectPatch(moved, { markdown: '# Plan\ndos' }, NOW);
  assert.deepEqual([edited.version, edited.updatedAt], [2, NOW]);
  assert.equal(shared.applyObjectPatch(edited, { markdown: '# Plan\ndos' }, NOW).version, 2, 'el mismo texto no es una versión nueva');
  const loose = shared.applyObjectPatch(edited, { owner: null, hidden: false });
  assert.ok(!('owner' in loose) && !('via' in loose) && !('hidden' in loose));
});

test('un cambio que no es de la clase se rechaza, no se ignora', () => {
  assert.throws(() => shared.applyObjectPatch(note(), { url: 'https://a.test' }), /no admite «url»/);
  assert.throws(() => shared.applyObjectPatch({ id: 'g', kind: 'group', ...box, title: 'G', tone: 'blue', collapsed: false }, { owner: 's1' }), /no admite «owner»/);
});

test('el navegador solo acepta direcciones web', () => {
  assert.equal(shared.webUrl('localhost:6006/x'), 'http://localhost:6006/x');
  assert.equal(shared.webUrl('ejemplo.com'), 'https://ejemplo.com/');
  for (const bad of ['file:///etc/passwd', 'javascript://x', 'chrome://gpu', '']) assert.throws(() => shared.webUrl(bad));
  assert.equal(host.newObjectSchema.safeParse({ kind: 'browser', ...box, title: 'T', url: 'file:///etc/passwd' }).success, false);
  assert.equal(host.newObjectSchema.parse({ kind: 'browser', ...box, title: 'T', url: '' }).url, '', 'una pestaña nueva nace sin dirección');
  assert.equal(host.objectPatchSchema.safeParse({ url: 'javascript://x' }).success, false);
  assert.equal(host.objectPatchSchema.safeParse({ x: 1, raro: true }).success, false, 'campos desconocidos no pasan');
});

test('nodos del host → objetos: lo que no es un objeto del lienzo no se pinta ni se inventa', () => {
  assert.equal(host.fromHostNode({ id: 't', type: 'terminal', title: 'zsh', ...box, data: {} }), null);
  assert.equal(host.fromHostNode({ id: 'n', type: 'note', title: 'Sin caja', data: { text: 'x' } }), null);
  assert.equal(host.fromHostNode({ id: 'v', type: 'reference', title: 'Video', ...box, data: { kind: 'video', file: 'a.mp4' } }), null);
  assert.deepEqual(host.fromHostNode({ id: 'n', type: 'note', title: 'Plan', ...box, data: { text: '# Plan', spaceId: 'sp', hidden: true, owner: 's1', via: 'mention', version: 3 } }), {
    id: 'n', kind: 'note', ...box, spaceId: 'sp', hidden: true, owner: 's1', via: 'mention', version: 3, markdown: '# Plan',
  });
  assert.equal(host.fromHostNode({ id: 'z', type: 'zone', title: 'Zona', ...box, data: { color: 'mint' } }).tone, 'green', 'el color de la app anterior se traduce');
  assert.equal(host.fromHostNode({ id: 'b', type: 'browser', title: 'B', ...box, data: { url: 'file:///x' } }).url, '', 'una dirección no web no se carga');
  const file = '0123456789abcdef0123456789abcdef.png';
  const img = host.fromHostNode({ id: 'i', type: 'reference', title: 'Captura', ...box, data: { kind: 'image', file, mime: 'image/png', aspect: 1.5, note: 'mira esto' } }, new Map([['i', `/refs/${file}`]]));
  assert.deepEqual([img.kind, img.why, img.path, img.origin, img.version], ['image', 'mira esto', `/refs/${file}`, 'file', 1]);
  assert.equal(host.fromHostNode({ id: 'i', type: 'reference', title: 'X', ...box, data: { kind: 'image', file: '../../etc/passwd' } }), null);
});

test('objeto → host: el data se envía entero y conserva lo que no es nuestro', () => {
  const created = host.hostCreate({ kind: 'note', ...box, x: 40.4, markdown: '## **Plan** de hoy\nuno', spaceId: 'sp', owner: 's1', via: 'mention' }, NOW);
  assert.deepEqual(created, { type: 'note', title: 'Plan de hoy', x: 40, y: 60, width: 360, height: 420, data: { spaceId: 'sp', text: '## **Plan** de hoy\nuno', version: 1, updatedAt: NOW, owner: 's1', via: 'mention' } });
  const node = { id: 'n', ...created, data: { ...created.data, ajeno: 7 } };
  const moved = host.hostUpdate(node, { x: 90 }, NOW);
  assert.deepEqual(moved.patch, { x: 90 }, 'mover no reescribe el data');
  const edited = host.hostUpdate(node, { markdown: 'Otra cosa', owner: null, hidden: true }, NOW);
  assert.equal(edited.patch.title, 'Otra cosa');
  assert.deepEqual(edited.patch.data, { spaceId: 'sp', text: 'Otra cosa', version: 2, updatedAt: NOW, ajeno: 7, hidden: true });
  assert.throws(() => host.hostUpdate({ id: 't', type: 'terminal', title: 'zsh', ...box, data: {} }, { x: 1 }, NOW), /no es un objeto del lienzo/);
  const { add, extra } = host.hostImage({ ...box, bytes: new Uint8Array([1, 2, 3]), title: 'Captura', natural: { width: 800, height: 600 }, origin: 'pasted', owner: 's1', via: 'paste' }, NOW);
  assert.equal(add.data, 'AQID');
  assert.deepEqual(extra, { origin: 'pasted', natural: { width: 800, height: 600 }, version: 1, createdAt: NOW, owner: 's1', via: 'paste' });
});

test('solo se leen archivos con nombre de referencia de imagen', async () => {
  await assert.rejects(host.readImageFile('/etc/passwd'), /no es una imagen del lienzo/);
});

test('el almacén en memoria crea, cambia, borra y avisa de cada cambio', async () => {
  const store = createMemoryObjects(() => NOW);
  const seen = [];
  const off = store.subscribe((objects) => seen.push(objects.map((doc) => doc.id)));
  const created = await store.create({ kind: 'note', ...box, markdown: 'hola' });
  assert.deepEqual([created.version, created.updatedAt], [1, NOW]);
  const picture = await store.addImage({ ...box, bytes: new Uint8Array([9]), title: 'Captura', natural: { width: 4, height: 3 }, origin: 'pasted' });
  assert.deepEqual([...(await store.readImage(picture.id)).bytes], [9]);
  assert.equal((await store.update(created.id, { markdown: 'adiós' })).version, 2);
  await assert.rejects(store.update(created.id, { tone: 'red' }), /no admite/);
  await assert.rejects(store.addImage({ ...box, bytes: new Uint8Array(0), title: 'x', natural: { width: 1, height: 1 }, origin: 'file' }), /vacía/);
  await store.remove(created.id);
  await assert.rejects(store.update(created.id, { x: 1 }), /ya no está/);
  assert.deepEqual(seen, [[], ['obj-1'], ['obj-1', 'obj-2'], ['obj-1', 'obj-2'], ['obj-2']]);
  off();
  await store.remove(picture.id);
  assert.equal(seen.length, 5);
});

test('se pinta lo del espacio que no está cerrado; la barra también lista lo cerrado', () => {
  const docs = [note(), note({ id: 'n2', hidden: true }), note({ id: 'n3', spaceId: 'otro' }), { id: 'g', kind: 'group', ...box, title: 'Misión', tone: 'blue', collapsed: false }];
  assert.deepEqual(model.shownObjects(docs, undefined).map((doc) => doc.id), ['g', 'n1'], 'el grupo va debajo');
  assert.deepEqual(model.shownObjects(docs, 'otro').map((doc) => doc.id), ['n3']);
  assert.deepEqual(model.mapItemsOf(docs, 'p', undefined), [
    { id: 'n1', kind: 'note', title: 'Plan', projectId: 'p' },
    { id: 'n2', kind: 'note', title: 'Plan (cerrado)', projectId: 'p' },
    { id: 'g', kind: 'group', title: 'Misión', projectId: 'p' },
  ]);
});

test('un objeto nuevo no nace encima de otro', () => {
  const placed = model.settle({ x: 0, y: 0, width: 100, height: 100 }, [{ x: 50, y: 50, width: 100, height: 100 }, { x: 0, y: 170, width: 100, height: 100 }]);
  assert.ok(placed.y >= 270 && placed.x === 0);
  assert.deepEqual(model.centered({ x: 100, y: 100 }, { width: 50, height: 20 }), { x: 75, y: 90, width: 50, height: 20 });
  assert.equal(model.sessionAt({ x: 10, y: 10 }, new Map([['s1', { x: 0, y: 0, width: 20, height: 20 }]])), 's1');
  assert.equal(model.sessionAt({ x: 30, y: 10 }, new Map([['s1', { x: 0, y: 0, width: 20, height: 20 }]])), undefined);
});

test('el grupo encierra lo que cae dentro de su marco, sin lista guardada', () => {
  const group = { id: 'g', kind: 'group', x: 0, y: 0, width: 1000, height: 1000, title: 'Misión', tone: 'blue', collapsed: false };
  const docs = [group, note({ x: 100, y: 100 }), note({ id: 'fuera', x: 2000, y: 0 }), note({ id: 'cerrada', x: 100, y: 100, hidden: true })];
  const members = model.membersOf(group, docs, [session()], new Map([['s1', { x: 200, y: 200, width: 520, height: 660 }]]));
  assert.deepEqual(members.map((member) => [member.id, member.kind]), [['s1', 'session'], ['n1', 'note']]);
});

test('una entrega solo consta como recibida si su marca está en la conversación del host', () => {
  const pending = model.attachmentsOf(session(), [note({ owner: 's1', via: 'mention' })], LOCAL);
  assert.deepEqual(pending, [{ id: 'n1', kind: 'note', title: 'Plan', via: 'mention', version: 1 }]);
  const due = model.dueDeliveries([session()], [note({ owner: 's1' }), note({ id: 'vacía', owner: 's1', markdown: '  ' }), note({ id: 'suelta' })], LOCAL);
  assert.deepEqual(due.map((item) => [item.sessionId, item.doc.id]), [['s1', 'n1']]);
  const delivery = model.deliveryOf(due[0].doc, due[0].attachment);
  assert.match(delivery.text, /\[phantom:adjunto n1 v1\]/);

  /* Pedida pero aún sin eco del host: enviándose, y no se pide otra vez. */
  const sent = { sent: new Set([model.deliveryKey('n1', 1)]), failed: new Map() };
  assert.deepEqual(model.attachmentsOf(session(), [note({ owner: 's1' })], sent)[0].sending, { version: 1 });
  assert.deepEqual(model.dueDeliveries([session()], [note({ owner: 's1' })], sent), []);

  /* El host la devuelve como mensaje del usuario: recibida, en su turno. */
  const heard = session({ messages: [said('u1', 'hola'), { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'ok' }] }, said('u2', delivery.text)] });
  const received = model.attachmentsOf(heard, [note({ owner: 's1' })], sent)[0];
  assert.deepEqual(received.received, { version: 1, turn: 2 });
  assert.equal(received.sending, undefined);
  assert.deepEqual(model.dueDeliveries([heard], [note({ owner: 's1' })], sent), []);

  /* Se anota en el objeto; con la conversación ya recortada por el host, sigue constando y no se repite. */
  assert.deepEqual(model.confirmedDeliveries([heard], [note({ owner: 's1' })]), [{ id: 'n1', delivered: { version: 1, turn: 2 } }]);
  const noted = note({ owner: 's1', delivered: { version: 1, turn: 2 } });
  assert.deepEqual(model.confirmedDeliveries([heard], [noted]), []);
  assert.deepEqual(model.attachmentsOf(session(), [noted], LOCAL)[0].received, { version: 1, turn: 2 });
  assert.deepEqual(model.dueDeliveries([session()], [noted], LOCAL), []);
  assert.ok(!('delivered' in shared.applyObjectPatch(noted, { owner: 's2', via: 'drop' })), 'otra dueña no la ha recibido');
  assert.deepEqual(host.hostUpdate({ id: 'n1', type: 'note', title: 'Plan', ...box, data: { text: '# Plan\nuno', owner: 's1', version: 1 } }, { delivered: { version: 1, turn: 2 } }, NOW).patch, { data: { text: '# Plan\nuno', owner: 's1', version: 1, delivered: { version: 1, turn: 2 } } });

  /* La nota cambió después: toca entregar la versión nueva, una vez. */
  const changed = model.dueDeliveries([heard], [note({ owner: 's1', version: 2, markdown: 'otra' })], sent);
  assert.deepEqual(changed.map((item) => item.attachment.version), [2]);

  /* En la cola del host cuenta como enviándose; sin conexión no se escribe nada. */
  const queued = session({ queue: [{ id: 'q', text: delivery.text }] });
  assert.deepEqual(model.attachmentsOf(queued, [note({ owner: 's1' })], LOCAL)[0].sending, { version: 1 });
  assert.deepEqual(model.dueDeliveries([session({ offline: true })], [note({ owner: 's1' })], LOCAL), []);

  /* El rechazo del host se conserva con su motivo. */
  const failed = { sent: sent.sent, failed: new Map([['n1', { version: 1, reason: 'host caído' }]]) };
  assert.deepEqual(model.attachmentsOf(session(), [note({ owner: 's1' })], failed)[0].failed, { version: 1, reason: 'host caído' });
});

test('la imagen se entrega por su archivo del host; sin archivo, se dice', () => {
  const doc = image({ owner: 's1', why: 'el botón se corta' });
  const [attachment] = model.attachmentsOf(session(), [doc], LOCAL);
  assert.equal(attachment.file, '0123456789abcdef0123456789abcdef.png');
  const delivery = model.deliveryOf(doc, attachment);
  assert.match(delivery.text, /\/refs\/w/);
  assert.match(delivery.text, /el botón se corta/);
  assert.match(model.deliveryOf(image({ path: undefined }), attachment).reason, /no tiene un archivo/);
  assert.deepEqual(model.attachableFor('s1', [doc, note(), note({ id: 'cerrada', hidden: true }), { id: 'b', kind: 'browser', ...box, title: 'B', url: '' }], undefined).map((item) => item.id), ['n1']);
});

test('la edad se lee de la fecha real; sin fecha no se inventa', () => {
  const at = Date.parse(NOW);
  assert.equal(model.ageOf(undefined, at), '');
  assert.equal(model.ageOf(NOW, at + 20_000), 'ahora');
  assert.equal(model.ageOf(NOW, at + 5 * 60_000), '5 min');
  assert.equal(model.ageOf(NOW, at + 3 * 3_600_000), '3 h');
  assert.equal(model.ageOf(NOW, at + 49 * 3_600_000), '2 d');
});
