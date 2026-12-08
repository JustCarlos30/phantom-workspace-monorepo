import { test, expect } from '@playwright/test';
import net from 'node:net';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

/** Lo que guarda el host aislado, leído por su socket (solo lectura): la prueba no se fía de lo que pinta la app. */
const hostCall = (f, method, payload = {}) => new Promise((resolve, reject) => {
  const socket = net.createConnection(f.env.PHANTOM_HOST_SOCKET);
  let buffer = '';
  const timer = setTimeout(() => { socket.destroy(); reject(new Error(`El host no contestó ${method}`)); }, 10000);
  socket.on('error', error => { clearTimeout(timer); reject(error); });
  socket.on('connect', () => socket.write(`${JSON.stringify({ id: 'e2e', method, payload })}\n`));
  socket.on('data', data => {
    buffer += data;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1);
      if (message.id !== 'e2e') continue;
      clearTimeout(timer); socket.destroy();
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    }
  });
});
const project = async (f) => (await hostCall(f, 'state.get')).workspaces.find(workspace => workspace.name === 'inicio-e2e');
const sessionsOf = (workspace) => workspace.nodes.filter(node => node.type === 'terminal' && node.data?.chat);
const notesOf = (workspace) => workspace.nodes.filter(node => node.type === 'note');

/**
 * Gestos con eventos de puntero entregados al elemento (como en `layout.spec.mjs`): no dependen de qué tape
 * el punto ni de que quepa en la ventana. `from` es el punto de la ventana donde se pulsa; sin él, el centro.
 */
async function gesture(page, locator, { from, dx = 0, dy = 0, shiftKey = false, altKey = false } = {}) {
  const box = await locator.boundingBox();
  const start = from ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await locator.dispatchEvent('pointerdown', { button: 0, clientX: start.x, clientY: start.y, shiftKey, pointerId: 1, isPrimary: true });
  await page.evaluate(([x, y, mx, my, shift, alt]) => {
    const send = (type, px, py) => window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: px, clientY: py, shiftKey: shift, altKey: alt, pointerId: 1, isPrimary: true }));
    if (mx || my) for (let step = 1; step <= 5; step += 1) send('pointermove', x + (mx * step) / 5, y + (my * step) / 5);
    send('pointerup', x + mx, y + my);
  }, [start.x, start.y, dx, dy, shiftKey, altKey]);
}
/** Pulsa un botón sin pasar por el ratón: lo que flota sobre el lienzo puede quedar bajo un instrumento. */
const tap = async (locator) => { await expect(locator).toBeEnabled(); await locator.dispatchEvent('click'); };
/** Clic derecho en un punto de la ventana, entregado al elemento. */
const rightClick = (locator, at) => locator.evaluate((el, [x, y]) => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y })); }, [at.x, at.y]);

test('lienzo: selección múltiple, menú contextual, mover de espacio, borrar un espacio y comentarios, guardados en el host', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    const dock = page.getByRole('region', { name: 'Crear' });
    const plane = page.getByRole('group', { name: 'Plano de trabajo' });
    const frame = page.locator('[data-canvas-session]');
    const bar = page.getByRole('toolbar', { name: 'Selección' });
    const fit = async () => { await page.getByRole('button', { name: /^Zoom / }).click(); await page.getByRole('menuitem', { name: /Ajustar todo/ }).click(); };
    /** La cámara, deducida de una sesión: su caja del host contra su caja en pantalla. */
    const camera = async () => {
      const node = sessionsOf(await project(f))[0];
      const box = await page.locator(`[data-canvas-slot="${node.id}"]`).boundingBox();
      const z = box.width / node.width;
      return { z, toClient: (x, y) => ({ x: box.x + (x - node.x) * z, y: box.y + (y - node.y) * z }) };
    };
    /** Mayús + arrastrar el fondo con un marco que lo cubre todo. */
    const marqueeAll = () => gesture(page, plane, { from: { x: -6000, y: -6000 }, dx: 14000, dy: 14000, shiftKey: true });

    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(frame).toHaveCount(1);
    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(frame).toHaveCount(2);
    await expect.poll(async () => sessionsOf(await project(f)).length).toBe(2);
    await fit();

    /* ---------- Selección múltiple ---------- */

    /* Mayús + clic suma; con dos hay barra de selección. */
    await gesture(page, frame.nth(0).locator('header h3').first(), { shiftKey: true });
    await expect(bar).toHaveCount(0);
    await gesture(page, frame.nth(1).locator('header h3').first(), { shiftKey: true });
    await expect(bar).toContainText('2 seleccionados');
    await expect(page.locator('[data-canvas-slot][data-picked]')).toHaveCount(2);

    /* Arrastrar la cabecera de una mueve las dos lo mismo (Alt: sin imán), y el host lo guarda. */
    const before = sessionsOf(await project(f));
    const { z } = await camera();
    await gesture(page, frame.nth(0).locator('header h3').first(), { dx: 120, dy: 80, altKey: true });
    await expect.poll(async () => sessionsOf(await project(f)).every((node, index) => node.x !== before[index].x)).toBe(true);
    const moved = sessionsOf(await project(f));
    for (const [index, node] of moved.entries()) {
      expect(Math.abs(node.x - before[index].x - 120 / z)).toBeLessThanOrEqual(2);
      expect(Math.abs(node.y - before[index].y - 80 / z)).toBeLessThanOrEqual(2);
      expect([node.width, node.height]).toEqual([before[index].width, before[index].height]);
    }

    /* Un clic en el fondo la vacía; el marco (Mayús + arrastrar el fondo) la vuelve a coger entera. */
    await gesture(page, plane, { from: { x: -5000, y: -5000 } });
    await expect(bar).toHaveCount(0);
    await marqueeAll();
    await expect(bar).toContainText('2 seleccionados');

    /* ---------- Mover de espacio ---------- */

    await page.getByRole('button', { name: /^Espacio Principal, 1 de 1/ }).click();
    await page.getByRole('button', { name: 'Nuevo espacio', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Espacio Espacio 2, 2 de 2/ })).toBeVisible();
    await expect(frame).toHaveCount(0);
    await page.getByRole('button', { name: /^Espacio Espacio 2, 2 de 2/ }).click();
    await page.getByRole('menuitemradio', { name: /^Principal/ }).click();
    await expect(frame).toHaveCount(2);
    const spaceId = (await project(f)).spaces[0].id;

    await marqueeAll();
    await tap(bar.getByRole('button', { name: 'Mover a…' }));
    await page.getByRole('menuitem', { name: 'Espacio 2', exact: true }).click();
    await expect.poll(async () => sessionsOf(await project(f)).map(node => node.data.spaceId)).toEqual([spaceId, spaceId]);
    await expect(frame).toHaveCount(0);
    await expect(bar).toHaveCount(0);
    const kept = sessionsOf(await project(f));
    expect(kept.map(node => [node.x, node.y])).toEqual(moved.map(node => [node.x, node.y]));
    expect(kept.every(node => node.data.chat), 'la sesión conserva su conversación al cambiar de espacio').toBe(true);

    /* ---------- Menú contextual ---------- */

    await page.getByRole('button', { name: /^Espacio Principal, 1 de 2/ }).click();
    await page.getByRole('menuitemradio', { name: /^Espacio 2/ }).click();
    await expect(frame).toHaveCount(2);
    await fit();

    /* En el fondo: una nota nace donde se abrió el menú, en el espacio que se ve. */
    const first = sessionsOf(await project(f))[0];
    /* Un punto libre a la derecha de las sesiones, dentro de la ventana: el menú nace ahí. */
    const spot = { x: first.x + 1100, y: first.y + 400 };
    let at = (await camera()).toClient(spot.x, spot.y);
    await rightClick(plane, at);
    await expect(page.getByRole('menu', { name: 'Acciones del lienzo' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Nota', exact: true }).click();
    await expect.poll(async () => notesOf(await project(f)).length).toBe(1);
    const note = notesOf(await project(f))[0];
    expect(note.data.spaceId).toBe(spaceId);
    expect(Math.abs(note.x + note.width / 2 - spot.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(note.y + note.height / 2 - spot.y)).toBeLessThanOrEqual(2);

    /* Sobre un nodo: pasarlo a otro espacio. */
    const noteSlot = page.locator(`[data-canvas-slot="${note.id}"]`);
    await expect(noteSlot).toHaveCount(1);
    const noteBox = await noteSlot.boundingBox();
    await rightClick(noteSlot.locator('header').first(), { x: noteBox.x + 20, y: noteBox.y + 10 });
    await expect(page.getByRole('menu', { name: 'Acciones del nodo' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Principal', exact: true }).click();
    await expect.poll(async () => notesOf(await project(f))[0].data.spaceId).toBe(undefined);
    await expect(noteSlot).toHaveCount(0);
    expect(notesOf(await project(f))[0].data.text ?? notesOf(await project(f))[0].data.markdown ?? '').toBe(note.data.text ?? note.data.markdown ?? '');

    /* Una sesión nueva también nace donde se pidió. */
    at = (await camera()).toClient(spot.x, spot.y);
    await rightClick(plane, at);
    await page.getByRole('menuitem', { name: 'Sesión', exact: true }).click();
    await expect.poll(async () => sessionsOf(await project(f)).length).toBe(3);
    const here = sessionsOf(await project(f))[2];
    expect(here.data.spaceId).toBe(spaceId);
    expect(Math.abs(here.x + here.width / 2 - spot.x)).toBeLessThanOrEqual(40);
    expect(Math.abs(here.y + here.height / 2 - spot.y)).toBeLessThanOrEqual(40);
    await expect(frame).toHaveCount(3);

    /* ---------- Borrar el espacio ---------- */

    await page.getByRole('button', { name: /^Espacio Espacio 2, 2 de 2/ }).click();
    await page.getByRole('button', { name: 'Borrar «Espacio 2»…', exact: true }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toContainText('3 cosas pasan a Principal');
    await confirm.getByRole('button', { name: 'Borrar el espacio', exact: true }).click();
    await expect.poll(async () => { const workspace = await project(f); return [(workspace.spaces ?? []).length, ...sessionsOf(workspace).map(node => node.data.spaceId)]; }).toEqual([0, undefined, undefined, undefined]);
    await expect(page.getByRole('button', { name: /^Espacio Principal, 1 de 1/ })).toBeVisible();
    await expect(frame).toHaveCount(3);
    await fit();

    /* ---------- Comentarios ---------- */

    const commentsOf = async () => (await project(f)).comments ?? [];
    const tool = page.getByRole('radio', { name: /^Comentario/ });
    /* En el fondo: el pin es del lienzo, en coordenadas del plano. */
    await tap(tool);
    at = (await camera()).toClient(spot.x + 2600, spot.y);
    await gesture(page, plane, { from: at });
    const draft = page.getByRole('textbox', { name: 'Comentario nuevo' });
    await draft.fill('Mira este hueco');
    await draft.press('Enter');
    await expect.poll(async () => (await commentsOf()).length).toBe(1);
    const loose = (await commentsOf())[0];
    expect([loose.nodeId ?? null, loose.messages[0].text, loose.resolved]).toEqual([null, 'Mira este hueco', false]);
    expect(Math.abs(loose.x - (spot.x + 2600))).toBeLessThanOrEqual(2);
    await expect(page.getByRole('button', { name: /^Comentario 1, abierto: Mira este hueco/ })).toHaveCount(1);

    /* Sobre una sesión: el pin va con ella, en fracción de su caja. */
    await tap(tool);
    await gesture(page, frame.nth(0).locator('header h3').first());
    await draft.fill('Revisa esta sesión');
    await draft.press('Enter');
    await expect.poll(async () => (await commentsOf()).length).toBe(2);
    const pinned = (await commentsOf())[1];
    const target = sessionsOf(await project(f)).find(node => node.id === pinned.nodeId);
    expect(target, 'el comentario queda clavado en una sesión del proyecto').toBeTruthy();
    expect(pinned.x >= 0 && pinned.x <= 1 && pinned.y >= 0 && pinned.y <= 1).toBe(true);

    /* Abrir el hilo, responder y enviarlo a una sesión: llega a su conversación y el hilo lo anota. */
    await tap(page.getByRole('button', { name: /^Comentario 2, abierto: Revisa esta sesión/ }));
    const thread = page.getByRole('dialog', { name: 'Comentario 2' });
    const reply = thread.getByRole('textbox', { name: 'Responder al comentario 2' });
    await reply.fill('Voy con ello');
    await reply.press('Enter');
    await expect.poll(async () => (await commentsOf())[1].messages.map(message => message.text)).toEqual(['Revisa esta sesión', 'Voy con ello']);
    await tap(thread.getByRole('button', { name: 'Enviar a una sesión' }));
    await page.getByRole('menuitem', { name: 'Nueva sesión' }).first().click();
    await expect.poll(async () => (await commentsOf())[1].messages.at(-1).author).toBe('Encargo');
    await expect(thread).toContainText('Encargado a Nueva sesión');
    const workspaceId = (await project(f)).id;
    await expect.poll(async () => {
      const chats = await Promise.all(sessionsOf(await project(f)).map(node => hostCall(f, 'chat.get', { workspaceId, nodeId: node.id })));
      return chats.filter(chat => JSON.stringify(chat.messages ?? []).includes('Te encargo el comentario #2 del lienzo, clavado sobre la sesión «Nueva sesión»')).length;
    }).toBe(1);
    await expect(page.getByRole('button', { name: /^Comentario 2, encargado: Revisa esta sesión/ })).toHaveCount(1);

    /* Resolver lo quita del lienzo y lo guarda resuelto. */
    await tap(thread.getByRole('button', { name: 'Resolver' }));
    await expect.poll(async () => (await commentsOf())[1].resolved).toBe(true);
    await expect(page.getByRole('button', { name: /^Comentario 2,/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Comentario 1,/ })).toHaveCount(1);

    /* ---------- Cerrar en bloque ---------- */

    await marqueeAll();
    await expect(bar).toContainText('4 seleccionados');
    await plane.focus();
    await page.keyboard.press('Delete');
    await expect(confirm).toContainText('3 sesiones se cierran');
    await expect(confirm).toContainText('1 objeto se borra');
    await confirm.getByRole('button', { name: 'Cerrar 4', exact: true }).click();
    await expect(frame).toHaveCount(0);
    await expect.poll(async () => notesOf(await project(f)).length).toBe(0);
    await expect(bar).toHaveCount(0);

    expect(errors).toEqual([]);
  } finally {
    await app?.close().catch(() => {});
    await f.close();
  }
});
