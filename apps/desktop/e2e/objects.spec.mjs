import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

const launch = (f) => electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });

test('objetos del lienzo: nota, imagen, grupo y navegador se crean, se guardan en el host y sobreviven al reinicio', async () => {
  const f = await fixture();
  /* Una página local real para el navegador: el <webview> la carga de verdad. */
  const site = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<title>Página E2E</title><h1>hola</h1>'));
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${site.address().port}/`;
  let app;
  try {
    app = await launch(f);
    let page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    const dock = page.getByRole('region', { name: 'Crear' });
    /* La terminal se ofrece porque hay PTY detrás (el host): su caso está en `terminal.spec.mjs`. */
    await expect(dock.getByRole('button', { name: 'Nota', exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Terminal', exact: true })).toBeVisible();

    /* Nota: nace editando; lo escrito se guarda al terminar. */
    await dock.getByRole('button', { name: 'Nota', exact: true }).click();
    const editor = page.getByRole('textbox', { name: /^Nota / });
    await expect(editor).toBeVisible();
    await editor.fill('# Plan del lienzo\n\nEsto lo guarda el host.');
    await editor.press('Control+Enter');
    await expect(page.getByRole('heading', { name: 'Plan del lienzo' }).first()).toBeVisible();
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await expect(rail.getByText('Plan del lienzo')).toBeVisible();

    /* Imagen pegada en el lienzo: sus bytes van a la carpeta de referencias del host. */
    await page.evaluate(async () => {
      const surface = new OffscreenCanvas(40, 30);
      surface.getContext('2d').fillRect(0, 0, 40, 30);
      const transfer = new DataTransfer();
      transfer.items.add(new File([await surface.convertToBlob({ type: 'image/png' })], 'captura.png', { type: 'image/png' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer }));
    });
    await expect(page.locator('[data-canvas-object][data-kind="image"]')).toHaveCount(1);
    await expect(rail.getByText('captura.png')).toBeVisible();

    /* Grupo. */
    await dock.getByRole('button', { name: 'Grupo', exact: true }).click();
    await expect(page.locator('[data-canvas-object][data-kind="group"]')).toHaveCount(1);

    /* Navegador: una pestaña en blanco hasta que se le da una dirección web; entonces carga la página real. */
    await dock.getByRole('button', { name: 'Navegador', exact: true }).click();
    const browser = page.locator('[data-canvas-object][data-kind="browser"]');
    await expect(browser).toHaveCount(1);
    await expect(browser.locator('webview')).toHaveCount(0);
    const bar = browser.getByRole('textbox', { name: 'Dirección' });
    await bar.fill('file:///etc/passwd');
    await bar.press('Enter');
    await expect(page.getByText('Solo se abren direcciones http o https')).toBeVisible();
    await expect(browser.locator('webview')).toHaveCount(0);
    await bar.fill(address);
    await bar.press('Enter');
    await expect(browser.locator('webview')).toHaveCount(1);
    /* El título lo cuenta la página viva, no la app. */
    await expect(browser.getByText('Página E2E').first()).toBeVisible();
    const guest = await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter(item => item.getType() === 'webview').map(item => { const prefs = item.getLastWebPreferences(); return { url: item.getURL(), node: prefs.nodeIntegration, isolated: prefs.contextIsolation, sandbox: prefs.sandbox, preload: prefs.preload ?? '' }; }));
    expect(guest).toEqual([{ url: address, node: false, isolated: true, sandbox: true, preload: '' }]);

    /* Mover la nota por su cabecera: la posición también se guarda. */
    await rail.getByText('Plan del lienzo').click();
    const noteBox = page.locator('[data-canvas-object][data-kind="note"]');
    await expect(noteBox).toBeInViewport();
    const before = await noteBox.boundingBox();
    const grip = await noteBox.locator('header').boundingBox();
    await page.mouse.move(grip.x + 30, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 130, grip.y + grip.height / 2 + 60, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await noteBox.boundingBox()).x - before.x)).toBeGreaterThan(60);

    /* El host se reinicia y la app también: todo sigue ahí, leído del host. */
    const restarting = f.restartHost();
    await restarting;
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
    app = await launch(f);
    page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    const railAgain = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await expect(railAgain.getByText('Plan del lienzo')).toBeVisible();
    await expect(railAgain.getByText('Página E2E')).toBeVisible();
    await expect(page.locator('[data-canvas-object][data-kind="group"]')).toHaveCount(1);
    /* La imagen se vuelve a leer del archivo que guardó el host. */
    await railAgain.getByText('captura.png').click();
    await expect.poll(() => page.locator('[data-canvas-object][data-kind="image"] img').first().evaluate(img => img.naturalWidth)).toBe(40);
    /* Elegirla en la barra vuela hasta ella. */
    await railAgain.getByText('Plan del lienzo').click();
    await expect(page.getByText('Esto lo guarda el host.')).toBeVisible();

    /* Cerrar la oculta sin destruirla; la barra la sigue listando y elegirla la reabre. */
    await page.locator('[data-canvas-object][data-kind="note"]').getByRole('button', { name: /Más acciones de/ }).click();
    await page.getByRole('menuitem', { name: /^Cerrar/ }).click();
    await expect(page.locator('[data-canvas-object][data-kind="note"]')).toHaveCount(0);
    await railAgain.getByText('Plan del lienzo (cerrado)').click();
    await expect(page.locator('[data-canvas-object][data-kind="note"]')).toHaveCount(1);
    expect(errors).toEqual([]);
    const again = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => again.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); await new Promise(resolve => site.close(resolve)); }
});
