import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmod, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

const launch = (f) => electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', ...args], { encoding: 'utf8' }).trim();

/**
 * El host es el real; `docker` es un doble en el PATH del fixture (fake-docker.mjs): no hay demonio ni
 * contenedores. Lo que se comprueba es el camino entero: hoja → IPC → main → socket → host → `docker`.
 */
async function fakeDocker(f, projects) {
  const file = path.join(f.home, 'bin', 'docker');
  await writeFile(file, `#!${process.execPath}\nimport { runDocker } from ${JSON.stringify(new URL('./fake-docker.mjs', import.meta.url).href)}; runDocker(${JSON.stringify({ home: f.home })});\n`);
  await chmod(file, 0o700);
  const containers = [];
  for (const { root, services, running } of projects) {
    const compose = path.join(root, 'compose.yaml'), project = `phantom-${createHash('sha256').update(root).digest('hex').slice(0, 24)}`;
    await writeFile(compose, JSON.stringify({ services }, null, 2));
    for (const service of running) containers.push({ id: createHash('sha256').update(`${project}/${service}`).digest('hex'), project, service, root, file: compose, status: 'running', ports: services[service]['x-e2e-ports'] });
  }
  await writeFile(path.join(f.home, 'docker-state.json'), JSON.stringify({ containers }));
  const calls = async () => (await readFile(path.join(f.home, 'docker-calls.log'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => JSON.parse(line));
  /* Las órdenes que cambian algo: `compose … up|stop|restart -- servicio`. */
  const orders = async () => (await calls()).filter(args => args.includes('compose') && !args.includes('config') && !args.includes('logs')).map(args => args.slice(args.indexOf('-p') + 2).join(' '));
  return { orders, breakDaemon: () => writeFile(path.join(f.home, 'docker-broken'), ''), fixDaemon: () => rm(path.join(f.home, 'docker-broken'), { force: true }) };
}

async function openProject(app, page, f) {
  await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
  await page.getByRole('button', { name: /inicio-e2e, rama main/ }).click();
  await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
  await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
}

test('hoja Entorno: servicios de los proyectos del host, registro, iniciar y detener con confirmación para otro proyecto, y abrir en el lienzo', async () => {
  test.setTimeout(120000);
  const f = await fixture();
  const site = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<title>Servicio E2E</title><h1>servicio</h1>'));
  await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
  const port = site.address().port, address = `http://127.0.0.1:${port}/`;
  let app;
  try {
    const docker = await fakeDocker(f, [
      { root: await realpath(f.project), running: ['web'], services: {
        web: { image: 'e2e', ports: [{ target: 80, published: String(port), protocol: 'tcp' }], 'x-e2e-ports': { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: String(port) }] } },
        db: { image: 'e2e', profiles: ['datos'] },
        roto: { image: 'e2e', 'x-e2e-fails': true },
      } },
      { root: await realpath(f.initial), running: ['cola'], services: { cola: { image: 'e2e' } } },
    ]);
    app = await launch(f);
    const page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    /* Las hojas son de dos columnas: necesitan el ancho de una ventana real, no el que dé el gestor de ventanas de la prueba. */
    await page.setViewportSize({ width: 1280, height: 800 });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await openProject(app, page, f);

    /* Se abre desde la barra superior, en el proyecto de la mesa. */
    await page.getByRole('banner').getByRole('button', { name: 'Entorno', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Entorno' });
    await expect(sheet).toBeVisible();
    const web = sheet.locator('[data-env-service="web"]'), db = sheet.locator('[data-env-service="db"]');
    await expect(web.getByText('En marcha')).toBeVisible();
    await expect(web.getByText(address)).toBeVisible();
    await expect(db.getByText('Sin crear')).toBeVisible();
    await expect(db.getByText('perfil datos')).toBeVisible();
    await expect(db.getByRole('button', { name: /^Registro/ })).toHaveCount(0);
    await expect(sheet.getByText('1 servicio en marcha de 3')).toBeVisible();
    expect(await docker.orders()).toEqual([]);

    /* Registro: las últimas líneas que da `docker compose logs`. */
    await web.getByRole('button', { name: 'Registro de web en proyecto-e2e' }).click();
    await expect(sheet.getByText(/arrancó el servicio web/)).toBeVisible();

    /* Detener e iniciar en el proyecto abierto: sin preguntar, y el estado que se ve es el que relee el host. */
    await web.getByRole('button', { name: 'Detener web en proyecto-e2e' }).click();
    await expect(web.getByText('Detenido')).toBeVisible();
    await expect(web.getByText(address)).toHaveCount(0);
    await db.getByRole('button', { name: 'Iniciar db en proyecto-e2e' }).click();
    await expect(db.getByText('En marcha')).toBeVisible();
    expect(await docker.orders()).toEqual(['stop -- web', 'up -d -- db']);

    /* Una acción que Docker rechaza: se ve su motivo y el servicio sigue como estaba. */
    const roto = sheet.locator('[data-env-service="roto"]');
    await roto.getByRole('button', { name: 'Iniciar roto en proyecto-e2e' }).click();
    await expect(sheet.getByText(/port is already allocated/)).toBeVisible();
    await expect(roto.getByText('Sin crear')).toBeVisible();
    await sheet.getByRole('button', { name: 'Cerrar aviso' }).click();
    await expect(sheet.getByText(/port is already allocated/)).toHaveCount(0);

    /* Otro proyecto: pide confirmación; cancelar no le pide nada a Docker. */
    await sheet.getByRole('navigation', { name: 'Proyectos' }).getByText('inicio-e2e', { exact: true }).click();
    const cola = sheet.locator('[data-env-service="cola"]');
    await expect(cola.getByText('En marcha')).toBeVisible();
    const before = (await docker.orders()).length;
    await cola.getByRole('button', { name: 'Detener cola en inicio-e2e' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByText(/otro proyecto/)).toBeVisible();
    await confirm.getByRole('button', { name: 'Cancelar' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(sheet).toBeVisible();
    expect((await docker.orders()).length).toBe(before);
    await cola.getByRole('button', { name: 'Detener cola en inicio-e2e' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Detener cola' }).click();
    await expect(cola.getByText('Detenido')).toBeVisible();
    expect((await docker.orders()).at(-1)).toBe('stop -- cola');

    /* Docker deja de responder: cada proyecto con Compose dice el motivo; no queda la lista anterior. */
    await docker.breakDaemon();
    await sheet.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(sheet.getByText(/Cannot connect to the Docker daemon/).first()).toBeVisible();
    await expect(cola).toHaveCount(0);
    await docker.fixDaemon();
    await sheet.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(cola.getByText('Detenido')).toBeVisible();

    /* Abrir la dirección de un servicio crea un navegador en el lienzo con esa página. */
    await sheet.getByRole('navigation', { name: 'Proyectos' }).getByText('proyecto-e2e', { exact: true }).click();
    await web.getByRole('button', { name: 'Iniciar web en proyecto-e2e' }).click();
    await expect(web.getByText('En marcha')).toBeVisible();
    await web.getByRole('button', { name: `Abrir ${address} en el lienzo` }).click();
    await expect(sheet).toHaveCount(0);
    const browser = page.locator('[data-canvas-object][data-kind="browser"]');
    await expect(browser).toHaveCount(1);
    await expect(browser.locator('webview')).toHaveAttribute('src', address);

    expect(errors).toEqual([]);
  } finally { await app?.close(); await new Promise(resolve => site.close(resolve)); await f.close(); }
});

test('hoja Historial: commits de la rama del proyecto y de una rama de sesión, detalle y diff de un commit', async () => {
  const f = await fixture();
  let app;
  try {
    /* Una rama con el nombre que el host da a las de sesión, con un commit propio, y otro commit en main. */
    git(f.project, 'checkout', '-q', '-b', 'phantom/terminal-sesion-e2e');
    await writeFile(path.join(f.project, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
    git(f.project, 'commit', '-qam', 'Suma: sumar en vez de restar', '-m', 'La resta era un error de la base.');
    git(f.project, 'checkout', '-q', 'main');
    await writeFile(path.join(f.project, 'LEEME.md'), '# Proyecto E2E\n');
    git(f.project, 'add', 'LEEME.md'); git(f.project, 'commit', '-qm', 'Docs: léeme');

    app = await launch(f);
    const page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    /* Las hojas son de dos columnas: necesitan el ancho de una ventana real, no el que dé el gestor de ventanas de la prueba. */
    await page.setViewportSize({ width: 1280, height: 800 });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    /* El proyecto de arranque: un solo commit. */
    await page.getByRole('banner').getByRole('button', { name: 'Historial', exact: true }).click();
    let sheet = page.getByRole('dialog', { name: 'Historial' });
    await expect(sheet.getByRole('option')).toHaveCount(1);
    await expect(sheet.getByRole('heading', { name: 'base' })).toBeVisible();
    await expect(sheet.getByText('2 archivos')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await openProject(app, page, f);
    /* Por el atajo del registro («G, H»). */
    await page.locator('body').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('g'); await page.keyboard.press('h');
    sheet = page.getByRole('dialog', { name: 'Historial' });
    await expect(sheet.getByRole('option')).toHaveCount(3);
    await expect(sheet.getByText('3 commits')).toBeVisible();
    /* Abre con el más reciente elegido y su diff a la vista (un commit pequeño se lee entero). */
    await expect(sheet.getByRole('heading', { name: 'Docs: léeme' })).toBeVisible();
    await expect(sheet.locator('[data-history-file="LEEME.md"]').getByText('# Proyecto E2E')).toBeVisible();

    /* El commit de la rama de sesión: mensaje, cuentas y diff real. */
    await sheet.getByRole('option', { name: /Suma: sumar en vez de restar/ }).click();
    await expect(sheet.getByText('La resta era un error de la base.')).toBeVisible();
    await expect(sheet.getByText(/^1 archivo/)).toBeVisible();
    const file = sheet.locator('[data-history-file="sum.mjs"]');
    await expect(file.getByText('export const sum = (a, b) => a + b;')).toBeVisible();
    await expect(file.getByText('export const sum = (a, b) => a - b;')).toBeVisible();
    /* Solo lectura: nada de «Visto» ni de descartar. */
    await expect(sheet.getByRole('checkbox')).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: /Descartar/ })).toHaveCount(0);

    /* Filtrar por la rama del proyecto deja fuera el trabajo de la sesión. */
    await sheet.getByRole('button', { name: /Rama/ }).click();
    await page.getByRole('option', { name: /^main/ }).click();
    await expect(sheet.getByRole('listbox', { name: 'Commits' }).getByRole('option')).toHaveCount(2);
    await expect(sheet.getByRole('option', { name: /Suma: sumar/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await app?.close(); await f.close(); }
});
