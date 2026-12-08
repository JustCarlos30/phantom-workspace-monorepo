import { test, expect } from '@playwright/test';
import { readFile, stat } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch as start } from './launch.mjs';

const launch = async f => {
  const started = await start(f);
  await expect(started.page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
  return started;
};
const zoomOf = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
const hostAnswers = socket => new Promise(resolve => {
  const client = net.createConnection(socket);
  client.once('connect', () => { client.destroy(); resolve(true); });
  client.once('error', () => resolve(false));
});

// Ajustes contra el host real y el perfil de Electron aislados: cada sección conectada guarda donde le toca,
// lo guardado sigue ahí al reiniciar la app, y lo no conectado lo dice.
test('Ajustes: guarda en el host y en el perfil, sobrevive al reinicio y «detener todo» apaga el host aislado', async () => {
  test.setTimeout(150000);
  const f = await fixture();
  let app;
  try {
    let page, errors;
    ({ app, page, errors } = await launch(f));
    expect(await zoomOf(app)).toBeCloseTo(1, 5);

    // Se abre con su atajo del registro (G, A) en modo host: antes decía «no conectado».
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    const settings = page.getByRole('dialog', { name: 'Ajustes' });
    await expect(settings).toBeVisible();
    const section = name => settings.getByRole('navigation', { name: 'Secciones de ajustes' }).getByRole('option', { name });
    const status = settings.getByRole('status');
    const save = settings.getByRole('button', { name: 'Guardar', exact: true });

    /* Agentes: proveedores que detecta el host, motor por área y shell, guardados con sus RPC. */
    await expect(settings.getByText('Detectando proveedores en el host…')).toHaveCount(0, { timeout: 30000 });
    await expect(settings.getByRole('switch', { name: 'Claude Code', exact: false }).or(settings.getByRole('button', { name: 'Buscar otra vez' }).first())).toBeVisible();
    await expect(settings.getByText('Conectada', { exact: true })).toBeVisible();
    const shell = settings.getByRole('textbox', { name: 'Shell' });
    await expect(shell).toHaveValue('');
    await shell.fill('/bin/sh');
    await expect(status).toHaveText('Cambios sin guardar en Agentes.');
    await save.click();
    await expect(status).toHaveText('Guardado.');
    // Permisos con los que nacen las sesiones del proyecto: se guardan en el host por el puente del proyecto.
    const defaults = settings.getByRole('button', { name: /Permisos al crear una sesión/ });
    await expect(defaults).toContainText('Lo decide el host');
    await defaults.click();
    await page.getByRole('option', { name: 'Autónomo: puede editar' }).click();
    await expect(status).toHaveText('Cambios sin guardar en Agentes.');
    await save.click();
    await expect(status).toHaveText('Guardado.');
    await expect(defaults).toContainText('Autónomo: puede editar');
    expect((await page.evaluate(() => window.phantom.workspace.snapshot())).extras.defaultPermissionMode).toBe('auto');
    // Lo que no está conectado lo dice en su fila, no ofrece un control que no guarda.
    await expect(settings.getByText('Tiempo límite de una tarea').locator('xpath=ancestor::*[@data-disabled][1]').getByText('No conectado')).toBeVisible();

    /* Git: integración del proyecto abierto. */
    await section('Git e integración').click();
    const checks = settings.getByRole('textbox', { name: 'Pruebas antes de integrar' });
    await expect(checks).toHaveValue('');
    await checks.fill('node check.mjs');
    await settings.locator('label', { has: page.getByRole('switch', { name: 'Integrar sola al terminar', exact: true }) }).click();

    /* Apariencia: densidad (tema) y tamaño de la interfaz (zoom de la ventana). */
    await section('Apariencia').click();
    await settings.getByRole('radio', { name: 'Compacta' }).click();
    await settings.getByRole('button', { name: /Tamaño de la interfaz/ }).click();
    await page.getByRole('option', { name: '125 %' }).click();

    /* Avisos: la preferencia se guarda en el perfil. */
    await section('Avisos').click();
    // El interruptor es su etiqueta: el <input> que lleva el rol está oculto a la vista.
    const toggle = name => settings.locator('label', { has: page.getByRole('switch', { name, exact: true }) }).click();
    await toggle('Sonido');
    await toggle('No molestar');

    /* Atajos: un choque se detecta y no se puede usar; uno libre se guarda. */
    await section('Atajos').click();
    await settings.getByRole('button', { name: 'Cambiar el atajo de Ajustes' }).click();
    const recorder = settings.getByRole('textbox', { name: 'Nuevo atajo para Ajustes' });
    await recorder.press('s');
    await expect(settings.getByText('Ya es de «Seleccionar»')).toBeVisible();
    await expect(settings.getByRole('button', { name: 'Usar', exact: true })).toBeDisabled();
    await recorder.press('Control+j');
    await settings.getByRole('button', { name: 'Usar', exact: true }).click();

    /* Voz: idioma y vocabulario para el motor local; el estado del motor es el real de este equipo. */
    await section('Voz').click();
    await expect(settings.getByText(/whisper\.cpp en este equipo|No hay motor de voz|Falta el modelo de voz/)).toBeVisible();
    await settings.getByRole('button', { name: /Idioma/ }).click();
    await page.getByRole('option', { name: 'Inglés (EE. UU.)' }).click();
    await settings.getByRole('textbox', { name: 'Palabra nueva' }).fill('Phantom');
    await settings.getByRole('button', { name: 'Añadir', exact: true }).click();

    await expect(status).toHaveText('Cambios sin guardar en Git e integración, Apariencia, Avisos, Atajos y Voz.');
    await save.click();
    await expect(status).toHaveText('Guardado.');
    await expect.poll(() => zoomOf(app)).toBeCloseTo(1.25, 5);
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
    const preferences = JSON.parse(await readFile(path.join(f.profile, 'preferences.json'), 'utf8'));
    expect(preferences).toMatchObject({ interfaceScale: 125, shortcuts: { 'settings.open': 'Ctrl J' }, voice: { language: 'en-US', vocabulary: ['Phantom'] }, notices: { sound: false, doNotDisturb: { until: 'hour' } } });

    /* Teléfono y Conexiones: fuera de alcance, y lo dicen. */
    await section('Teléfono').click();
    await expect(settings.getByText('Esta sección no está conectada')).toBeVisible();
    await expect(settings.getByText('Código nuevo')).toHaveCount(0);
    await section('Conexiones').click();
    await expect(settings.getByText('Esta sección no está conectada')).toBeVisible();

    /* Datos: carpeta real del host y exportación a un archivo (solo se sustituye el diálogo del SO). */
    await section('Datos y respaldo').click();
    await expect(settings.getByText(f.env.PHANTOM_WORKSPACE_HOME, { exact: true })).toBeVisible();
    const backup = path.join(f.home, 'respaldo.json');
    await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }); }, backup);
    await settings.getByRole('button', { name: 'Exportar…' }).click();
    await expect(status).toHaveText(`Exportación guardada en ${backup}`);
    const exported = JSON.parse(await readFile(backup, 'utf8'));
    expect(exported.workspaces.map(workspace => workspace.name)).toContain('inicio-e2e');
    expect(exported.settings).toEqual({}); // el host no exporta rutas ni credenciales de sus ajustes
    expect((await stat(backup)).mode & 0o777).toBe(0o600);

    /* Avanzado: versión real y diagnóstico de este equipo. */
    await section('Avanzado').click();
    await expect(settings.getByText(new RegExp(`Electron ${process.versions.electron ?? '\\d+'}`)).or(settings.getByText(/Electron \d+\.\d+\.\d+ · harness \d+\.\d+\.\d+/))).toBeVisible();
    await settings.getByRole('button', { name: /Diagnóstico/ }).click();
    await expect(settings.getByRole('textbox', { name: 'Diagnóstico de este equipo' })).toHaveValue(new RegExp(`"dataDir": "${f.env.PHANTOM_WORKSPACE_HOME}"`));
    expect(errors).toEqual([]);

    /* Reinicio de la app: lo guardado sigue ahí, en el host y en el perfil. */
    let exiting = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => exiting.exitCode).toBe(0);
    ({ app, page, errors } = await launch(f));
    await expect.poll(() => zoomOf(app)).toBeCloseTo(1.25, 5);
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
    // El atajo reasignado vale desde el arranque y el del registro ya no abre nada.
    const again = page.getByRole('dialog', { name: 'Ajustes' });
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    await page.waitForTimeout(300);
    await expect(again).toHaveCount(0);
    await page.keyboard.press('Control+j');
    await expect(again).toBeVisible();
    const row = name => again.getByRole('navigation', { name: 'Secciones de ajustes' }).getByRole('option', { name });
    await expect(again.getByRole('textbox', { name: 'Shell' })).toHaveValue('/bin/sh');
    await expect(again.getByRole('button', { name: /Permisos al crear una sesión/ })).toContainText('Autónomo: puede editar');
    await row('Git e integración').click();
    await expect(again.getByRole('textbox', { name: 'Pruebas antes de integrar' })).toHaveValue('node check.mjs');
    await expect(again.getByRole('switch', { name: 'Integrar sola al terminar', exact: true })).toBeChecked();
    await row('Apariencia').click();
    await expect(again.getByRole('radio', { name: 'Compacta' })).toBeChecked();
    await expect(again.getByRole('button', { name: /Tamaño de la interfaz/ })).toContainText('125 %');
    await row('Avisos').click();
    await expect(again.getByRole('switch', { name: 'Sonido' })).not.toBeChecked();
    await expect(again.getByRole('switch', { name: 'No molestar' })).toBeChecked();
    await row('Atajos').click();
    await expect(again.getByText('Cambiado. En el registro:')).toBeVisible();
    await row('Voz').click();
    await expect(again.getByRole('button', { name: /Idioma/ })).toContainText('Inglés (EE. UU.)');
    await expect(again.getByRole('listitem').filter({ hasText: 'Phantom' })).toBeVisible();
    await row('Datos y respaldo').click();
    await expect(again.getByText(/El último, el \d+ de \w+\./)).toBeVisible();
    // Importar: pide confirmación, sustituye el estado del host por el del archivo y la mesa sigue en su proyecto.
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, backup);
    await again.getByRole('button', { name: 'Importar…' }).click();
    await page.getByRole('alertdialog', { name: '¿Reemplazar todo?' }).getByRole('button', { name: 'Elegir archivo y reemplazar' }).click();
    // El atajo viejo (G, A) ya no es de Ajustes y su «A» creó una sesión, que nace con la shell de su copia de
    // trabajo: el host no importa con terminales en marcha y la ventana dice qué hacer.
    await expect(again.getByRole('status')).toHaveText(/^El host no importa con terminales en marcha/);
    await page.keyboard.press('Escape');
    await expect(again).toHaveCount(0);
    await page.getByRole('option', { name: /^Nueva sesión,/ }).hover();
    await page.getByRole('button', { name: 'Más acciones de Nueva sesión', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión', exact: true }).click();
    await expect(page.getByRole('option', { name: /^Nueva sesión,/ })).toHaveCount(0);
    await page.keyboard.press('Control+j');
    await row('Datos y respaldo').click();
    await again.getByRole('button', { name: 'Importar…' }).click();
    await page.getByRole('alertdialog', { name: '¿Reemplazar todo?' }).getByRole('button', { name: 'Elegir archivo y reemplazar' }).click();
    await expect(again.getByRole('status')).toHaveText(`Datos importados de ${backup}`);
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    /* Detener todo y salir: pide confirmación, apaga el host (este, aislado) y cierra la app. */
    await row('Avanzado').click();
    expect(await hostAnswers(f.env.PHANTOM_HOST_SOCKET)).toBe(true);
    await again.getByRole('button', { name: 'Detener todo…' }).click();
    const confirm = page.getByRole('alertdialog', { name: '¿Detener todo y salir?' });
    await expect(confirm).toBeVisible();
    expect(await hostAnswers(f.env.PHANTOM_HOST_SOCKET)).toBe(true); // sin el sí, no se apaga nada
    exiting = app.process();
    await confirm.getByRole('button', { name: 'Detener y salir' }).click();
    await expect.poll(() => exiting.exitCode, { timeout: 20000 }).toBe(0);
    app = undefined;
    await expect.poll(() => hostAnswers(f.env.PHANTOM_HOST_SOCKET)).toBe(false);
    expect(errors).toEqual([]);
  } catch (error) {
    // Si el cierre del entorno también falla, que no tape el fallo del recorrido.
    console.error(`Ajustes E2E: ${error instanceof Error ? error.stack : error}`);
    throw error;
  } finally { await app?.close().catch(() => {}); await f.close(); }
});
