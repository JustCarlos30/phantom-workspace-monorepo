import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';
import { hostProject } from './host-rpc.mjs';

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

    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();

    // La sesión se crea desde la interfaz: nace con copia y rama propias en el host, sin ninguna orden directa.
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    await rail.getByRole('option', { name: /^Nueva sesión,/ }).hover();
    await page.getByRole('button', { name: 'Más acciones de Nueva sesión', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Renombrar', exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Nombre de la sesión', exact: true }).fill('Sesión de revisión');
    await page.getByRole('dialog').getByRole('button', { name: 'Renombrar', exact: true }).click();
    await expect(rail.getByRole('option', { name: /^Sesión de revisión,/ })).toBeVisible();
    const node = (await hostProject(f, 'proyecto-e2e')).nodes.find(item => item.title === 'Sesión de revisión');
    const tree = node.data.worktree.path, branch = node.data.worktree.branch;
    expect(branch).toBe(`phantom/terminal-${node.id}`);
    expect(node.data.cwd).toBe(tree);

    // El comando de pruebas del proyecto se fija por Ajustes (settings:save → merge.configure), sin activar la cola.
    const command = `"${process.execPath}" check.mjs`;
    const saved = await page.evaluate(checks => window.phantom.settings.save({ integration: { checks } }), command);
    expect(saved.errors).toEqual([]);
    expect(saved.snapshot.integration).toMatchObject({ ok: true, value: { enabled: false, checks: command } });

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
