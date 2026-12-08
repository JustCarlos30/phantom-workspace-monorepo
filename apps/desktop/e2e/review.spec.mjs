import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

/** Una orden al host por su socket, como la app anterior: solo para dejar la mesa como la dejaría ella. */
function hostRpc(socketPath, method, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath), id = randomUUID();
    let buffer = '';
    const done = (error, value) => { clearTimeout(timer); socket.destroy(); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => done(new Error(`El host no respondió a ${method}`)), 20000);
    socket.setEncoding('utf8');
    socket.once('error', done);
    socket.once('connect', () => socket.write(`${JSON.stringify({ id, method, payload })}\n`));
    socket.on('data', chunk => {
      buffer += chunk;
      for (let at; (at = buffer.indexOf('\n')) >= 0;) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.id === id) done(message.error ? new Error(message.error.message) : null, message.result);
      }
    });
  });
}
const notes = (change = {}) => `${Array.from({ length: 20 }, (_, index) => change[index + 1] ?? `nota ${index + 1}`).join('\n')}\n`;

// Revisión e integración de una sesión contra el host real. Todo lo destructivo (descartar, registrar, integrar)
// ocurre en el repositorio temporal del fixture. Solo el modelo es un doble (e2e/provider-review.mjs).
test('una sesión edita → revisar → descartar un trozo → pedir cambios → abrir por orden de Phantom → integrar', async () => {
  const f = await fixture();
  let app;
  try {
    const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', ...args], { encoding: 'utf8' }).trim();
    // El host registra e integra con la identidad de Git del usuario: en el entorno aislado se le da una.
    await writeFile(path.join(f.env.HOME, '.gitconfig'), '[user]\n\tname = E2E\n\temail = e2e@example.invalid\n');
    await writeFile(path.join(f.project, 'notas.txt'), notes());
    git(f.project, 'add', '.'); git(f.project, 'commit', '-qm', 'notas');

    app = await electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });
    const page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();

    // Una sesión con copia y rama propias, como las crea la app anterior: nodo de chat más su terminal en el host.
    const socket = f.env.PHANTOM_HOST_SOCKET;
    const workspace = await hostRpc(socket, 'workspace.open', { path: f.project });
    const node = await hostRpc(socket, 'node.create', { workspaceId: workspace.id, type: 'terminal', title: 'Sesión de revisión', data: { chat: { provider: 'claude' } } });
    const { node: launched } = await hostRpc(socket, 'terminal.create', { workspaceId: workspace.id, nodeId: node.id, cols: 80, rows: 24, shell: '/bin/sh' });
    const tree = launched.data.worktree.path, branch = launched.data.worktree.branch;
    expect(branch).toBe(`phantom/terminal-${node.id}`);

    // El comando de pruebas del proyecto se fija por el puente de ajustes de Git (merge.configure), sin activar la cola.
    const settings = await page.evaluate(command => window.phantom.review.configureGit({ checks: command }), `"${process.execPath}" check.mjs`);
    expect(settings).toMatchObject({ enabled: false, auto: false, checks: { configured: true }, base: 'main' });

    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await rail.getByRole('option', { name: /^Sesión de revisión,/ }).click();
    const message = page.getByRole('textbox', { name: 'Mensaje para Sesión de revisión', exact: true });
    await expect(message).toBeVisible();
    await message.fill('Prepara los cambios para la revisión E2E');
    await message.press('Enter');
    await expect(page.getByText('Dejé los cambios listos para revisar.', { exact: true }).first()).toBeVisible();
    expect(await readFile(path.join(tree, 'sum.mjs'), 'utf8')).toContain('a + b');
    expect(await readFile(path.join(f.project, 'sum.mjs'), 'utf8')).toContain('a - b');

    // Al terminar el turno la sesión espera tu revisión, con la cuenta real de sus cambios.
    const sessionNode = page.locator(`[data-task-id="${node.id}"]`);
    await expect(sessionNode.getByText('Para revisar', { exact: true }).first()).toBeVisible();
    await expect(sessionNode.getByRole('region', { name: 'Cambios para revisar' }).getByText(/Terminó: 2 archivos/)).toBeVisible();
    // El aviso de Phantom lleva a la revisión: el botón del nodo puede quedar bajo la isla según el encuadre.
    await page.getByRole('region', { name: 'Te esperan' }).getByRole('button', { name: /Revisar/ }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Revisión de Sesión de revisión' });
    await expect(sheet.getByText(`Lista para integrar en main`, { exact: false })).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'sum.mjs', exact: true })).toBeVisible();
    const notesFile = sheet.getByRole('region', { name: 'notas.txt', exact: true });
    await expect(notesFile.getByText('nota 2 corregida', { exact: true })).toBeVisible();
    await expect(notesFile.getByText('nota 18 que sobra', { exact: true })).toBeVisible();

    // Marcar visto y descartar un trozo: en el worktree de la sesión esa línea vuelve a la base y la otra queda.
    await sheet.getByRole('region', { name: 'sum.mjs', exact: true }).getByText('Visto', { exact: true }).click();
    await expect(sheet.getByRole('region', { name: 'sum.mjs', exact: true }).getByRole('checkbox')).toBeChecked();
    await notesFile.getByRole('button', { name: 'Descartar bloque', exact: true }).last().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar bloque', exact: true }).click();
    await expect.poll(() => readFile(path.join(tree, 'notas.txt'), 'utf8')).toBe(notes({ 2: 'nota 2 corregida' }));

    // Comentar una línea y pedir cambios: el comentario llega a la conversación y la sesión devuelve otra vuelta.
    await notesFile.getByRole('button', { name: 'Comentar: Añadida, línea 2', exact: true }).click();
    await notesFile.getByRole('textbox', { name: /^Comentario sobre línea 2 de notas\.txt/ }).fill('Di «revisada»');
    await notesFile.getByRole('textbox', { name: /^Comentario sobre línea 2 de notas\.txt/ }).press('Control+Enter');
    await sheet.getByRole('button', { name: 'Pedir cambios (1)', exact: true }).click();
    await expect(page.getByText('Atendí tu comentario en notas.txt.', { exact: true }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByText(/- notas\.txt, línea 2: Di «revisada»/).first()).toBeVisible();

    // La orden `review.open` del coordinador abre la revisión de una sesión, ya con la vuelta nueva.
    await page.getByRole('button', { name: 'Quitar Sesión de revisión: pedir a Phantom', exact: true }).click();
    const phantom = page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    await phantom.fill('Abre la revisión de la sesión');
    await phantom.press('Enter');
    await expect(page.getByText('Te abro sus cambios.', { exact: true })).toBeVisible();
    await expect(sheet).toBeVisible();
    const round = sheet.getByRole('region', { name: 'notas.txt', exact: true });
    await expect(round.getByText('nota 2 revisada', { exact: true })).toBeVisible();
    await expect(round.getByText('nota 18 que sobra', { exact: true })).toHaveCount(0);
    // Lo visto se conserva entre vueltas para el archivo que no cambió.
    await expect(sheet.getByRole('region', { name: 'sum.mjs', exact: true }).getByRole('checkbox')).toBeChecked();

    // Integrar: el host registra lo pendiente, hace el merge en main, corre las pruebas del proyecto y lo deja.
    await sheet.getByRole('button', { name: 'Incorporar', exact: true }).click();
    await expect.poll(() => git(f.project, 'log', '-1', '--format=%s')).toBe(`Integrar Sesión de revisión (${branch})`);
    expect(await readFile(path.join(f.project, 'sum.mjs'), 'utf8')).toContain('a + b');
    expect(await readFile(path.join(f.project, 'notas.txt'), 'utf8')).toBe(notes({ 2: 'nota 2 revisada' }));
    expect(git(f.project, 'log', '-1', '--format=%s', branch)).toBe('Sesión de revisión: cambios de la sesión');
    expect(git(f.project, 'status', '--porcelain')).toBe('');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(rail.getByRole('option', { name: /^Sesión de revisión,.*Integrada/ })).toBeVisible();
    expect(errors).toEqual([]);
    const process_ = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process_.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
