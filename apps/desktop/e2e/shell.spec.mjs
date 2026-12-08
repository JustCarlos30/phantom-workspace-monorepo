import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';
const require = createRequire(import.meta.url);
const run = promisify(execFile);

// El shell de escritorio contra el host real: versión, menú, permisos, instancia única con carpeta, cerrar vs. salir,
// y el camino aviso → notificación → clic → proyecto. `PHANTOM_E2E_APP` apunta la misma prueba al ejecutable
// empaquetado. La bandeja y las notificaciones se anotan (modo `test`) en vez de salir al escritorio, y el aviso
// se inyecta: el doble del proveedor no pide permisos, así que la lista real de avisos está vacía.
test('una sola instancia, menú, permisos, bandeja y notificación que lleva al proyecto', async () => {
  const f = await fixture();
  const packaged = process.env.PHANTOM_E2E_APP;
  const executable = packaged || require('electron');
  // Sin empaquetar se lanza la carpeta de la app (no el archivo del main) para que la versión sea la de su package.json.
  const base = ['--no-sandbox', '--use-fake-device-for-media-stream', ...(packaged ? [] : [new URL('..', import.meta.url).pathname])];
  const env = { ...f.env, PHANTOM_DESKTOP_SHELL: 'test' };
  let app;
  try {
    const started = await launch(f, { executablePath: executable, args: base.slice(1), env });
    app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    // Versión real y si corre empaquetada.
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    expect(version).not.toBe('0.0.0');
    expect(await page.evaluate(() => window.phantom.shell.info())).toEqual({ version, packaged: Boolean(packaged) });

    // Menú nativo propio, no el de Electron por defecto.
    const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(item => [item.label, item.submenu.items.map(entry => entry.label)]));
    expect(labels.map(([label]) => label)).toEqual(['Phantom Workspace', 'Editar', 'Ver']);
    expect(labels[0][1]).toEqual(['Abrir ventana', 'Abrir carpeta…', '', 'Cerrar ventana (Phantom sigue abierto)', 'Salir']);

    // Permisos: el micrófono se concede a la ventana propia; cámara, ubicación y avisos web, no.
    const media = constraints => page.evaluate(async wanted => {
      try { const stream = await navigator.mediaDevices.getUserMedia(wanted); stream.getTracks().forEach(track => track.stop()); return 'granted'; }
      catch (error) { return error.name; }
    }, constraints);
    expect(await media({ audio: true })).toBe('granted');
    expect(await media({ video: true })).toBe('NotAllowedError');
    expect(await media({ audio: true, video: true })).toBe('NotAllowedError');
    expect(await page.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state)).toBe('denied');
    expect(await page.evaluate(() => Notification.requestPermission())).toBe('denied');
    // No hay unidad del host en el entorno aislado: la app no ofrece arrancarlo.
    expect((await page.evaluate(() => window.phantom.shell.hostService())).available).toBe(false);

    // Los proyectos que conoce el host, para armar un aviso de uno que no es el abierto.
    await expect.poll(async () => (await page.evaluate(() => window.phantom.attention.snapshot()))?.projects.map(project => project.name)).toContain('inicio-e2e');
    const { projects } = await page.evaluate(() => window.phantom.attention.snapshot());
    const first = projects.find(project => project.name === 'inicio-e2e');

    // Segunda invocación con una carpeta: sale sola y la primera instancia abre ese proyecto.
    const second = await run(executable, [...base, f.project], { env, timeout: 20000 });
    expect(second.stderr).not.toMatch(/Error/);
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

    // Cerrar la ventana la oculta: la app sigue viva en la bandeja.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => { const [win] = BrowserWindow.getAllWindows(); return Boolean(win) && !win.isDestroyed() && !win.isVisible(); })).toBe(true);
    expect(app.process().exitCode).toBe(null);

    // Con la ventana oculta, algo pasa a necesitar a Carlos en el otro proyecto: notificación y cuenta en la bandeja.
    const item = { id: `feed:${first.id}`, projectId: first.id, projectName: first.name, source: 'feed', kind: 'blocked', notice: 'interrupt', title: 'Despliegue detenido', ask: 'Falta tu decisión' };
    const snapshot = { revision: 10_000, status: { state: 'connected' }, projects, items: [item] };
    await app.evaluate(({ BrowserWindow }, value) => {
      globalThis.__phantomShell.attention(value);
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('attention:update', value);
    }, snapshot);
    const shell = () => app.evaluate(() => ({ notices: globalThis.__phantomShell.notices, tray: globalThis.__phantomShell.tray() }));
    expect((await shell()).notices).toEqual([{ title: 'inicio-e2e · Despliegue detenido', body: 'Bloqueada: Falta tu decisión', silent: false, itemId: item.id }]);
    expect((await shell()).tray.tooltip).toBe('Phantom Workspace · 1 te necesita');
    expect((await shell()).tray.labels.slice(0, 2)).toEqual(['1 te necesita', 'inicio-e2e · Despliegue detenido']);
    // La misma foto otra vez no vuelve a notificar.
    await app.evaluate((_electron, value) => globalThis.__phantomShell.attention({ ...value, revision: value.revision + 1 }), snapshot);
    expect((await shell()).notices).toHaveLength(1);

    // Una sesión que se dejó de vigilar (preferencia del perfil) no notifica; la bandeja sí la cuenta.
    await page.evaluate(() => window.phantom.settings.watchSession('nodo-en-pausa', 'Sesión en pausa', false));
    const paused = { id: 'chat:nodo-en-pausa', projectId: first.id, projectName: first.name, nodeId: 'nodo-en-pausa', source: 'chat', kind: 'permission', notice: 'interrupt', title: 'Sesión en pausa', ask: 'Bash: npm test' };
    await app.evaluate((_electron, value) => globalThis.__phantomShell.attention(value), { ...snapshot, revision: snapshot.revision + 2, items: [item, paused] });
    expect((await shell()).notices).toHaveLength(1);
    expect((await shell()).tray.tooltip).toBe('Phantom Workspace · 2 te necesitan');
    // Al volver a vigilarla, un aviso nuevo suyo sí notifica.
    await page.evaluate(() => window.phantom.settings.watchSession('nodo-en-pausa', 'Sesión en pausa', true));
    await app.evaluate((_electron, value) => globalThis.__phantomShell.attention(value), { ...snapshot, revision: snapshot.revision + 3, items: [item, { ...paused, ask: 'Bash: git push' }] });
    expect((await shell()).notices.at(-1)).toEqual({ title: 'inicio-e2e · Sesión en pausa', body: 'Permiso: Bash: git push', silent: false, itemId: paused.id });
    await app.evaluate((_electron, value) => globalThis.__phantomShell.attention(value), { ...snapshot, revision: snapshot.revision + 4 });

    // Clic en la notificación: la ventana vuelve y la mesa cambia al proyecto del aviso.
    await app.evaluate((_electron, id) => globalThis.__phantomShell.openItem(id), item.id);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    // «Salir» sí sale, limpio.
    expect(errors).toEqual([]);
    const process = app.process();
    await app.evaluate(({ Menu }) => { Menu.getApplicationMenu().items[0].submenu.items.at(-1).click(); }).catch(() => undefined);
    await expect.poll(() => process.exitCode).toBe(0);
    app = undefined;
  // En modo `test` cerrar la ventana no sale: si la prueba falló antes de «Salir», el proceso se corta.
  } finally { app?.process().kill('SIGKILL'); await f.close(); }
});
