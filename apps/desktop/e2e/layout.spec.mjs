import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

const launch = (f) => electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });

/** Lo que guarda el host aislado, leído por su socket (solo lectura): la prueba no se fía de lo que pinta la app. */
const hostState = (f) => new Promise((resolve, reject) => {
  const socket = net.createConnection(f.env.PHANTOM_HOST_SOCKET);
  let buffer = '';
  const timer = setTimeout(() => { socket.destroy(); reject(new Error('El host no contestó state.get')); }, 10000);
  socket.on('error', error => { clearTimeout(timer); reject(error); });
  socket.on('connect', () => socket.write(`${JSON.stringify({ id: 'e2e', method: 'state.get', payload: {} })}\n`));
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
/**
 * Arrastra con eventos de puntero entregados al elemento: el tamaño de la ventana lo decide el gestor de
 * ventanas (en mosaico puede medir 150 px) y el ratón real no alcanzaría lo que queda fuera de ella.
 * Con Alt, sin imán: el desplazamiento es exacto.
 */
async function drag(page, locator, dx, dy) {
  const box = await locator.boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await locator.dispatchEvent('pointerdown', { button: 0, clientX: from.x, clientY: from.y, pointerId: 1, isPrimary: true });
  await page.evaluate(([x, y, mx, my]) => {
    const send = (type, px, py) => window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: px, clientY: py, altKey: true, pointerId: 1, isPrimary: true }));
    for (let step = 1; step <= 5; step += 1) send('pointermove', x + (mx * step) / 5, y + (my * step) / 5);
    send('pointerup', x + mx, y + my);
  }, [from.x, from.y, dx, dy]);
}
const projectOf = async (f, name) => (await hostState(f)).workspaces.find(workspace => workspace.name === name);
const sessionsOf = (workspace) => workspace.nodes.filter(node => node.type === 'terminal' && node.data?.chat);

test('layout: mover y redimensionar una sesión, crear y renombrar un espacio y su cámara se guardan en el host y sobreviven al reinicio', async () => {
  const f = await fixture();
  let app;
  try {
    app = await launch(f);
    let page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    const dock = page.getByRole('region', { name: 'Crear' });

    /* Una sesión nueva nace con caja propia en el host, en el espacio principal. */
    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    const frame = page.locator('[data-canvas-session]');
    await expect(frame).toHaveCount(1);
    await expect.poll(async () => sessionsOf(await projectOf(f, 'inicio-e2e')).length).toBe(1);
    const born = sessionsOf(await projectOf(f, 'inicio-e2e'))[0];
    expect([born.width, born.height, born.data.spaceId]).toEqual([520, 660, undefined]);

    /* Moverla por su cabecera: el host guarda la posición nueva, en las mismas coordenadas del plano. */
    const zoom = async () => Number((await page.getByRole('button', { name: /^Zoom / }).getAttribute('aria-label')).match(/Zoom (\d+)/)[1]) / 100;
    const z = await zoom();
    await drag(page, frame.locator('header h3').first(), 160, 100);
    await expect.poll(async () => sessionsOf(await projectOf(f, 'inicio-e2e'))[0].x).not.toBe(born.x);
    const moved = sessionsOf(await projectOf(f, 'inicio-e2e'))[0];
    expect(Math.abs(moved.x - born.x - 160 / z)).toBeLessThanOrEqual(2);
    expect(Math.abs(moved.y - born.y - 100 / z)).toBeLessThanOrEqual(2);

    /* Redimensionarla por la esquina. */
    await drag(page, frame.getByRole('separator', { name: 'Cambiar el tamaño de Nueva sesión' }), 80, -60);
    await expect.poll(async () => sessionsOf(await projectOf(f, 'inicio-e2e'))[0].width).not.toBe(520);
    const sized = sessionsOf(await projectOf(f, 'inicio-e2e'))[0];
    expect(Math.abs(sized.width - 520 - 80 / z)).toBeLessThanOrEqual(2);
    expect(Math.abs(sized.height - 660 + 60 / z)).toBeLessThanOrEqual(2);
    expect([sized.x, sized.y]).toEqual([moved.x, moved.y]);

    /* Un espacio nuevo: la app va a él y ahí no está la sesión del principal. */
    await page.getByRole('button', { name: /^Espacio Principal, 1 de 1/ }).click();
    await page.getByRole('button', { name: 'Nuevo espacio', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Espacio Espacio 2, 2 de 2/ })).toBeVisible();
    await expect(frame).toHaveCount(0);

    /* Renombrarlo. */
    await page.getByRole('button', { name: /^Espacio Espacio 2, 2 de 2/ }).click();
    await page.getByRole('button', { name: 'Renombrar «Espacio 2»…', exact: true }).click();
    const name = page.getByRole('textbox', { name: 'Nombre del espacio' });
    await name.fill('Revisión');
    await name.press('Enter');
    await expect(page.getByRole('button', { name: /^Espacio Revisión, 2 de 2/ })).toBeVisible();

    /* Una sesión creada aquí pertenece a este espacio, y su cámara se guarda aparte de la del principal. */
    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(frame).toHaveCount(1);
    await page.getByRole('button', { name: 'Acercar', exact: true }).click();
    await expect.poll(async () => {
      const workspace = await projectOf(f, 'inicio-e2e');
      const space = workspace.spaces?.find(item => item.name === 'Revisión');
      return space && sessionsOf(workspace).filter(node => node.data.spaceId === space.id).length === 1 && space.camera.zoom !== 1;
    }).toBe(true);
    const saved = await projectOf(f, 'inicio-e2e');
    const zoomed = await zoom();
    expect(Math.abs(saved.spaces[0].camera.zoom - zoomed)).toBeLessThan(0.01);

    /* Una carpeta que no es un repositorio dice por qué no se abre, y el proyecto sigue abierto. */
    const loose = path.join(f.home, 'carpeta-suelta');
    await mkdir(loose);
    await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, loose);
    await page.getByRole('button', { name: /inicio-e2e, rama main/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByText(/«.*carpeta-suelta» no es un repositorio Git/)).toBeVisible();
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    /* El host se reinicia y la app también: espacio, sesiones, cajas y cámara vuelven del host. */
    await f.restartHost();
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
    app = await launch(f);
    page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    /* La ventana recuerda en qué espacio estaba, y el lienzo abre con la cámara guardada de ese espacio. */
    await expect(page.getByRole('button', { name: /^Espacio Revisión, 2 de 2/ })).toBeVisible();
    await expect(page.locator('[data-canvas-session]')).toHaveCount(1);
    await expect.poll(zoom).toBe(zoomed);
    const after = await projectOf(f, 'inicio-e2e');
    expect(after.spaces).toEqual(saved.spaces);
    const main = sessionsOf(after).find(node => !node.data.spaceId);
    expect([main.x, main.y, main.width, main.height]).toEqual([sized.x, sized.y, sized.width, sized.height]);

    /* De vuelta al principal con Alt+1: la sesión movida sigue donde se dejó, con su tamaño. */
    await page.keyboard.press('Alt+1');
    await expect(page.getByRole('button', { name: /^Espacio Principal, 1 de 2/ })).toBeVisible();
    const back = page.locator('[data-canvas-session]');
    await expect(back).toHaveCount(1);
    const zMain = await zoom();
    const shown = await back.boundingBox();
    expect(Math.abs(shown.width - sized.width * zMain)).toBeLessThanOrEqual(3);
    expect(Math.abs(shown.height - sized.height * zMain)).toBeLessThanOrEqual(3);
    /* Abrir no reescribe nada: el host tiene exactamente lo que se guardó antes de reiniciar. */
    const settled = await projectOf(f, 'inicio-e2e');
    expect(sessionsOf(settled).map(node => [node.id, node.x, node.y, node.width, node.height])).toEqual(sessionsOf(after).map(node => [node.id, node.x, node.y, node.width, node.height]));
    expect(errors).toEqual([]);
  } finally {
    await app?.close().catch(() => {});
    await f.close();
  }
});
