import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

test('proyecto → sesión → tarea → evidencia → revisión, reconexión y cierre aislados', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    // Se sustituye solo el selector nativo del SO, no el IPC ni el RPC del proyecto.
    await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await expect(rail.getByText('Aún no hay sesiones')).toBeVisible();
    await expect(rail.getByRole('button', { name: 'Nueva sesión', exact: true })).toBeVisible();
    await page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    const message = page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true });
    await expect(message).toBeVisible();
    // A 1440×900 (la ventana de producción) la sesión recién enfocada queda a 125 % con su pie bajo la isla de
    // Phantom, y alejar un paso cambia de banda y quita esos controles. Se hace lo que haría la persona, sin clics
    // forzados: cerrar la conversación y subir el lienzo con la rueda sobre una zona vacía.
    await page.getByRole('button', { name: 'Cerrar la conversación', exact: true }).click();
    await page.mouse.move(1200, 300);
    await page.mouse.wheel(0, 80);
    // Modelo y esfuerzo: el catálogo viene de `chat.models` del host y lo elegido vuelve confirmado por `chat.get`.
    await page.getByRole('button', { name: /^Modelo: por defecto/ }).click();
    await expect(page.getByRole('menuitemradio', { name: 'opus', exact: true })).toBeVisible();
    await page.getByRole('menuitemradio', { name: 'sonnet', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Modelo: sonnet/ })).toBeVisible();
    await page.getByRole('button', { name: 'Esfuerzo: por defecto', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'alto', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Esfuerzo: alto', exact: true })).toBeVisible();
    await message.fill('Registra la tarea para corregir la suma de este proyecto');
    await message.press('Enter');
    await expect(page.getByText(/Registré la tarea task_/)).toBeVisible();
    const id = await f.readTaskId();
    await expect(page.locator(`[data-task-id="${id}"]`)).toBeAttached();
    await page.getByRole('button', { name: /Opciones de vista/ }).click();
    await page.getByRole('menuitem', { name: /Ajustar todo/ }).click();
    const taskNode = page.locator(`[data-task-id="${id}"]`);
    await taskNode.dblclick();
    await page.getByRole('button', { name: 'Ver tarea: Corregir la suma del proyecto aislado', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Checks', exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Ejecutar tarea', exact: true }).click();
    await expect(sheet.getByText('Completada', { exact: true })).toBeVisible();
    expect(await readFile(`${f.project}/sum.mjs`, 'utf8')).toContain('a + b');
    // La ficha procede del registro real del controlador; ejecutar un proceso no basta para completar.
    await expect(sheet.getByText('Suma correcta', { exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Ver los cambios', exact: true }).click();
    const review = page.getByRole('dialog');
    await expect(review.getByText('sum.mjs', { exact: true }).first()).toBeVisible();
    await expect(review.getByText('Evidencia del intento', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    const restartingHost = f.restartHost();
    await expect(rail.getByRole('status').getByText('Host sin conexión', { exact: false })).toBeVisible();
    await restartingHost;
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();
    await expect(page.getByText(/Registré la tarea task_/)).toBeVisible();
    // El estado del harness se lee en el pie de la conversación de Phantom.
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    const restartingHarness = f.restartHarness();
    await expect(page.getByText('Harness sin conexión', { exact: false })).toBeVisible();
    await restartingHarness;
    await expect(page.getByText('Harness 0.11.0', { exact: false })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Opciones de vista/ }).click();
    await page.getByRole('menuitem', { name: /Ajustar todo/ }).click();
    await expect(page.locator(`[data-task-id="${id}"]`)).toBeVisible();
    await expect(page.getByRole('group', { name: /Tarea creada durante la desconexión, Lista/ })).toBeVisible();
    // «En reposo» ya viene abierta en la app: la fila está a la vista sin desplegar la sección.
    await page.getByRole('option', { name: /^Nueva sesión,/ }).hover();
    await page.getByRole('button', { name: 'Más acciones de Nueva sesión', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toHaveCount(0);
    const restartingAfterClose = f.restartHost();
    await expect(page.getByText('Host sin conexión', { exact: false })).toBeVisible();
    await restartingAfterClose;
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
