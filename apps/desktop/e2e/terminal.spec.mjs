import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

const launch = (f) => electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });

test.setTimeout(120_000);

test('terminal real: se crea desde el dock, ejecuta en el PTY del host, y se reconecta tras reiniciar la app y el host', async () => {
  const f = await fixture();
  /* La configuración de Claude del usuario aislado: el host solo marca la confianza si el archivo ya existe. */
  const claudeConfig = path.join(f.env.HOME, '.claude.json');
  await writeFile(claudeConfig, '{"projects":{}}\n', { mode: 0o600 });
  let app;
  const errors = [];
  const open = async () => {
    app = await launch(f);
    const page = await app.firstWindow();
    /* xterm necesita sitio y la ventana de la E2E mide lo que decida el gestor de ventanas (en mosaico, muy poco):
       se fija el área de la página, no la ventana. */
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await expect.poll(() => page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([1440, 900]);
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    return page;
  };
  const quit = async () => { const process = app.process(); await app.close(); app = undefined; await expect.poll(() => process.exitCode).toBe(0); };
  /** Teclea en xterm de verdad: el texto va por IPC al main, por el socket al host y al PTY. */
  const run = async (page, view, command) => {
    /* Clic con el ratón en la pantalla, por coordenadas (Playwright desplazaría el lienzo para centrarla). Se
       repite si el nodo aún se estaba colocando: `toBeFocused` no sirve, exige el foco del sistema en la ventana. */
    await expect(async () => {
      const box = await view.locator('.xterm-screen').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + Math.min(80, box.height / 2));
      expect(await page.evaluate(() => document.activeElement?.className)).toBe('xterm-helper-textarea');
    }).toPass({ timeout: 10000 });
    await page.keyboard.type(command); await page.keyboard.press('Enter');
  };
  /** Pulsa con el teclado: no depende de qué parte del nodo tapen la barra o el dock a este zoom. */
  const press = async (page, button) => { await button.focus(); await page.keyboard.press('Enter'); };
  try {
    let page = await open();
    const dock = page.getByRole('region', { name: 'Crear' });
    await dock.getByRole('button', { name: 'Terminal', exact: true }).click();
    const node = page.locator('[data-terminal-node]');
    await expect(node).toHaveCount(1);
    let view = page.getByRole('group', { name: 'Terminal de Terminal 1' });
    await expect(view).toHaveAttribute('data-process', 'running');
    /* El host le dio un worktree propio: la rama va en el chip. */
    await expect(view.locator('[data-place="branch"]')).toContainText(/^phantom\/terminal-/);
    /* La salida es la del proceso, no el eco de lo tecleado: la shell hace la cuenta. */
    await run(page, view, 'echo hola-$((40+2))');
    await expect(view.locator('.xterm-rows')).toContainText('hola-42');
    /* La shell corre en ese worktree, con su rama. */
    await run(page, view, 'git rev-parse --abbrev-ref HEAD | tr a-z A-Z');
    await expect(view.locator('.xterm-rows')).toContainText(/PHANTOM\/TERMINAL-/);
    /* Tamaño de texto: se guarda en el nodo del host. */
    await press(page, view.getByRole('button', { name: 'Ampliar el texto' }));
    await expect(view.getByLabel('Tamaño del texto: 14 píxeles')).toBeVisible();

    /* Se reinicia solo la app: el proceso sigue en el host y la vista recupera su pantalla. */
    await quit();
    page = await open();
    await expect(page.locator('[data-terminal-node]')).toHaveCount(1);
    await page.getByRole('navigation', { name: 'Resumen del espacio' }).getByText('Terminal 1').first().click();
    view = page.getByRole('group', { name: 'Terminal de Terminal 1' });
    await expect(view).toHaveAttribute('data-process', 'running');
    await expect(view.locator('.xterm-rows')).toContainText('hola-42');
    await expect(view.getByLabel('Tamaño del texto: 14 píxeles')).toBeVisible();
    await run(page, view, 'echo sigue-$((6*7))');
    await expect(view.locator('.xterm-rows')).toContainText('sigue-42');

    /* Se reinicia el host: el PTY era suyo y muere con él (terminado si el host cerró en orden, perdido si cayó).
       Se dice, se conserva el historial y se relanza en el mismo nodo. */
    await f.restartHost();
    await expect(view).toHaveAttribute('data-process', /^(exited|lost)$/);
    await expect(view.getByText(/El proceso (terminó|se perdió)/)).toBeVisible();
    await expect(view.locator('.xterm-rows')).toContainText('sigue-42');
    await press(page, view.getByRole('button', { name: 'Nueva sesión' }));
    await expect(view).toHaveAttribute('data-process', 'running');
    await run(page, view, 'echo otra-$((50-8))');
    await expect(view.locator('.xterm-rows')).toContainText('otra-42');
    await expect(view.locator('[data-place="branch"]')).toContainText(/^phantom\/terminal-/);

    /* «Te necesita»: el host lee en la pantalla el diálogo de confianza de Claude (aquí lo imprime la shell, sin
       gastar un turno de modelo). El nodo lo dice y «Sí» lo contesta desde la app: el host marca la carpeta como
       confiable en la configuración aislada y acepta el diálogo, con lo que `read` termina. */
    await run(page, view, "printf 'Accessing workspace:\\n Quick safety check: Is this a project you created or one you trust?\\n 1. Yes, I trust this folder\\n'; read x; clear; echo confio-$((40+2))");
    const asking = page.locator('[data-terminal-node]');
    await expect(asking.getByText('Pide confiar en esta carpeta').first()).toBeVisible();
    await press(page, asking.getByRole('button', { name: 'Sí', exact: true }));
    await expect(view.locator('.xterm-rows')).toContainText('confio-42');
    await expect(asking.getByRole('button', { name: 'Sí', exact: true })).toHaveCount(0);
    expect(Object.values(JSON.parse(await readFile(claudeConfig, 'utf8')).projects).some(entry => entry.hasTrustDialogAccepted === true)).toBe(true);

    /* Cerrar la vista no termina el proceso: xterm se desmonta y al reabrir la pantalla sigue ahí. */
    const more = page.locator('[data-terminal-node]').getByRole('button', { name: 'Más acciones de Terminal 1' });
    await press(page, more);
    await page.getByRole('menuitem', { name: /^Cerrar la vista/ }).click();
    await expect(page.locator('[data-terminal-node] .xterm')).toHaveCount(0);
    await expect(page.getByText('Vista cerrada. El proceso sigue en marcha en el host.')).toBeVisible();
    await press(page, page.locator('[data-terminal-node]').getByRole('button', { name: 'Abrir la vista' }));
    await expect(view).toHaveAttribute('data-process', 'running');
    await expect(view.locator('.xterm-rows')).toContainText('confio-42');

    /* Terminar el proceso deja el nodo y su historial; quitarlo del lienzo es otra orden. */
    await press(page, view.getByRole('button', { name: 'Terminar el proceso' }));
    await expect(view).toHaveAttribute('data-process', 'exited');
    await expect(view.getByText(/El proceso terminó/)).toBeVisible();
    await press(page, more);
    await page.getByRole('menuitem', { name: 'Quitar del lienzo' }).click();
    await expect(page.locator('[data-terminal-node]')).toHaveCount(0);
    expect(errors).toEqual([]);
    await quit();
  } finally { await app?.close(); await f.close(); }
});
