import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

test.setTimeout(150_000);

const PAGE = `<!doctype html><title>Página del agente</title>
<body style="margin:0;background:rgb(0,128,0);color:white;font:20px sans-serif">
<h1>Hola, agente</h1>
<input id="nombre" aria-label="Nombre"><button id="saludar" onclick="document.querySelector('#saludo').textContent = 'Hola, ' + document.querySelector('#nombre').value; console.log('saludo listo')">Saludar</button>
<p id="saludo"></p><button id="ventana" onclick="window.open('/emergente')">Ventana nueva</button></body>`;

test('navegador de agentes: una sesión del host abre una página local, la lee, la maneja y la captura; apagado, la app no se registra', async () => {
  const f = await fixture();
  const site = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(request.url === '/' ? PAGE : `<title>Otra ${request.url}</title><h1>otra</h1>`));
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${site.address().port}/`;
  const hostData = f.env.PHANTOM_WORKSPACE_HOME, descriptor = path.join(hostData, 'agent-browser.json');
  let app;
  try {
    /* El interruptor: sin él la app no abre el socket ni toca el descriptor (segunda parte de la prueba). */
    const started = await launch(f, { env: { ...f.env, PHANTOM_DESKTOP_AGENT_BROWSER: 'on' } }); app = started.app;
    let page = started.page;
    const errors = started.errors;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    /* La sesión del agente: una terminal real del host. Al lanzarla, el host le escribe su credencial de navegador. */
    await page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Terminal', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Terminal de Terminal 1' })).toHaveAttribute('data-process', 'running');
    const [credential] = await readdir(path.join(hostData, 'browser-terminals'));
    const { token, workspaceId, nodeId } = JSON.parse(await readFile(path.join(hostData, 'browser-terminals', credential), 'utf8'));
    await expect.poll(async () => JSON.parse(await readFile(descriptor, 'utf8').catch(() => '{}')).app).toBe('phantom-desktop');

    /**
     * El «agente»: la CLI real del host (`$PHANTOM_BROWSER_CLI`) con las variables que el host inyecta en el PTY.
     * Es lo que ejecuta un agente dentro de la terminal; aquí se lanza aparte para leer su salida sin modelo.
     */
    const agentEnv = { PATH: process.env.PATH, PHANTOM_BROWSER_ENDPOINT: descriptor, PHANTOM_BROWSER_TOKEN: token, PHANTOM_BROWSER_SESSION: credential.replace(/\.json$/, ''), PHANTOM_BROWSER_WORKSPACE: workspaceId };
    const agent = (args, env = {}) => new Promise(resolve => execFile(process.execPath, [path.join(process.env.PHANTOM_E2E_HOST_ROOT, 'scripts/workspace-browser.mjs'), ...args], { env: { ...agentEnv, ...env } },
      (error, stdout, stderr) => {
        /* Una salida que no es JSON se devuelve tal cual: la aserción que la reciba dirá qué llegó. */
        let result = null;
        if (!error) { try { result = JSON.parse(stdout); } catch { result = { raw: stdout }; } }
        resolve({ ok: !error, stderr: stderr.trim(), result });
      }));

    /* Abre la página: aparece como nodo navegador del lienzo, guardado en el host con su dueña. */
    const opened = await agent(['open', address]);
    expect(opened.stderr).toBe('');
    expect(opened.result).toMatchObject({ ready: true, reused: false, key: 'preview', available: true, url: address, title: 'Página del agente' });
    const node = page.locator('[data-canvas-object][data-kind="browser"]');
    await expect(node).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Resumen del espacio' }).getByText('Página del agente')).toBeVisible();

    /* La página es un <webview> en la partición de agentes: sin Node, sin preload, aislada y en sandbox. */
    const guests = await app.evaluate(({ webContents, session }) => webContents.getAllWebContents().filter(item => item.getType() === 'webview').map(item => {
      const prefs = item.getLastWebPreferences();
      return { url: item.getURL(), agentPartition: item.session === session.fromPartition('persist:phantom-agentes'), node: prefs.nodeIntegration, isolated: prefs.contextIsolation, sandbox: prefs.sandbox, preload: prefs.preload ?? '' };
    }));
    expect(guests).toEqual([{ url: address, agentPartition: true, node: false, isolated: true, sandbox: true, preload: '' }]);
    /* Permisos denegados en esa partición. */
    expect(await app.evaluate(({ session }) => session.fromPartition('persist:phantom-agentes').isPersistent())).toBe(true);
    expect(await app.evaluate(({ webContents }) => webContents.getAllWebContents().find(item => item.getType() === 'webview').executeJavaScript('navigator.permissions.query({ name: "geolocation" }).then(status => status.state)'))).toBe('denied');

    /* Lee el título y el texto; rellena y pulsa; lee la consola. */
    const read = await agent(['read']);
    expect(read.result).toMatchObject({ title: 'Página del agente', url: address });
    expect(read.result.text).toContain('Hola, agente');
    expect(read.result.controls.map(control => control.id)).toEqual(['nombre', 'saludar', 'ventana']);
    expect((await agent(['fill', '--selector', '#nombre', '--value', 'Phantom'])).result).toMatchObject({ filled: true });
    expect((await agent(['click', '--selector', '#saludar'])).result).toMatchObject({ clicked: true });
    expect((await agent(['read', '--selector', '#saludo'])).result.text).toBe('Hola, Phantom');
    await expect.poll(async () => (await agent(['console'])).result.messages.map(item => item.message)).toContain('saludo listo');

    /* Captura: un PNG en la carpeta privada del host, con lo que la página pinta (su fondo verde). */
    const pixel = async () => {
      const shot = await agent(['screenshot']);
      expect(shot.stderr).toBe('');
      expect(path.dirname(shot.result.path)).toBe(path.join(hostData, 'browser-artifacts', workspaceId));
      return app.evaluate(({ nativeImage }, file) => { const image = nativeImage.createFromPath(file), bitmap = image.toBitmap(), size = image.getSize(); const at = 4 * (size.width * (size.height - 4) + 4); return { wide: size.width > 600, bgr: [bitmap[at], bitmap[at + 1], bitmap[at + 2]] }; }, shot.result.path);
    };
    expect(await pixel()).toEqual({ wide: true, bgr: [0, 128, 0] });

    /* El nodo lleva a su dueña: la terminal que abrió la página. */
    await page.getByRole('navigation', { name: 'Resumen del espacio' }).getByText('Página del agente').click();
    await expect(node).toBeInViewport();
    await expect(page.getByRole('article', { name: 'Página del agente, Vista de la sesión, Lista, de Terminal 1' })).toBeVisible();
    await expect(node.getByRole('button', { name: /^De Terminal 1.*Ir a la sesión$/ })).toBeVisible();
    /* Cerca, la página viva se enseña sobre su hueco; es la misma que maneja el agente. */
    await expect(page.locator('[data-agent-page][data-shown]')).toHaveCount(1);
    const saved = await app.evaluate(async ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('window.phantom.workspace.snapshot().then(state => state.objects.filter(item => item.kind === "browser"))'));
    expect(saved).toMatchObject([{ owner: nodeId, agent: { key: 'preview' }, url: address }]);

    /* Lejos, el nodo suelta la página pero sigue viva: el agente la lee y la captura sin que nadie la mire. */
    await page.keyboard.press('Escape');
    const table = page.viewportSize();
    /* La rueda sobre la página es de la página: se aleja con el puntero en el lienzo, a un lado del nodo. */
    await page.mouse.move(table.width - 30, table.height / 2);
    await page.keyboard.down('Control');
    for (let step = 0; step < 12 && await page.locator('[data-agent-anchor]').count() > 0; step += 1) { await page.mouse.wheel(0, 400); await page.waitForTimeout(150); }
    await page.keyboard.up('Control');
    await expect(page.locator('[data-agent-anchor]')).toHaveCount(0);
    await expect(page.locator('[data-agent-page][data-shown]')).toHaveCount(0);
    await expect(page.locator('[data-agent-page]')).toHaveCount(1);
    expect((await agent(['read', '--selector', '#saludo'])).result.text).toBe('Hola, Phantom');
    expect(await pixel()).toEqual({ wide: true, bgr: [0, 128, 0] });

    /* Lo que no es una dirección web, o quien no tiene la credencial de la sesión, no pasa. */
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)']) {
      const refused = await agent(['open', url]);
      expect(refused.ok).toBe(false);
      expect(refused.stderr).toMatch(/http/i);
    }
    expect((await agent(['read'], { PHANTOM_BROWSER_TOKEN: 'f'.repeat(64) })).stderr).toBe('Acceso browser no autorizado');
    await expect(node).toHaveCount(1);

    /* Una ventana nueva se carga en la misma vista: no nace otra ventana ni sale al navegador del sistema. */
    await app.evaluate(({ shell }) => { globalThis.__opened = []; shell.openExternal = async url => { globalThis.__opened.push(url); }; });
    expect((await agent(['click', '--selector', '#ventana'])).result).toMatchObject({ clicked: true });
    await expect.poll(async () => (await agent(['read'])).result?.title).toBe('Otra /emergente');
    expect(await app.evaluate(({ BrowserWindow, webContents }) => ({ windows: BrowserWindow.getAllWindows().length, guests: webContents.getAllWebContents().filter(item => item.getType() === 'webview').length, opened: globalThis.__opened }))).toEqual({ windows: 1, guests: 1, opened: [] });

    /* Tope de vistas vivas: con la quinta, la que lleva más sin usarse se duerme; reabrirla la despierta. */
    for (const key of ['dos', 'tres', 'cuatro', 'cinco']) expect((await agent(['open', `${address}${key}`, '--key', key])).result).toMatchObject({ ready: true, title: `Otra /${key}` });
    await expect(node).toHaveCount(5);
    await expect(page.locator('[data-agent-page]')).toHaveCount(4);
    expect((await agent(['status'])).result).toMatchObject({ available: false });
    expect((await agent(['read'])).stderr).toMatch(/vista dormida/);
    expect((await agent(['open', address])).result).toMatchObject({ ready: true, reused: true, title: 'Página del agente' });
    await expect(page.locator('[data-agent-page]')).toHaveCount(4);
    expect((await agent(['status', '--key', 'dos'])).result).toMatchObject({ available: false });
    expect((await agent(['context'])).result.panels.map(panel => panel.key)).toEqual(['preview', 'dos', 'tres', 'cuatro', 'cinco']);

    /* Al salir, la app retira su registro. */
    expect(errors).toEqual([]);
    let child = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => child.exitCode).toBe(0);
    expect(existsSync(descriptor)).toBe(false);

    /* Apagado (por defecto): la app no se registra como navegador y el agente recibe el error del host, no un éxito falso. */
    ({ app, page } = await launch(f, { errors }));
    await expect(page.getByRole('navigation', { name: 'Resumen del espacio' }).getByText('Página del agente')).toBeVisible();
    await expect(page.locator('[data-agent-pages]')).toHaveCount(0);
    expect(existsSync(descriptor)).toBe(false);
    const off = await agent(['open', address]);
    expect(off.ok).toBe(false);
    expect(off.stderr).toMatch(/ENOENT/);
    expect(errors).toEqual([]);
    child = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => child.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); await new Promise(resolve => site.close(resolve)); }
});
