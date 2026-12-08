import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { fixture } from './fixture.mjs';
const require = createRequire(import.meta.url);

// La sesión completa contra el host real: modelo predeterminado, borrador, renombrar, subagente con contexto y
// coste, cola (sacar para editar, enviar ya), conversación nueva y archivar/restaurar. Solo el modelo es un doble.
test('sesión completa: modelo, borrador, nombre, subagente, cola, conversación nueva y archivo', async () => {
  const f = await fixture();
  let app;
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', new URL('../out/main/index.js', import.meta.url).pathname], env: f.env });
    const page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    // El escritorio de pruebas puede ser un gestor en mosaico con otras ventanas abiertas: el tamaño del lienzo
    // se fija por CDP para que el recorrido no dependa de cuántas haya ni toque el gestor de ventanas.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1500);
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    // La conversación de Phantom se queda cerrada: abierta, tapa el pie del nodo de sesión.
    await expect(page.getByText('Host conectado', { exact: false }).first()).toBeVisible();
    const create = page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Nueva sesión', exact: true });
    await create.click();
    const first = page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true });
    await expect(first).toBeVisible();
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });

    // Modelo: elegir uno y volver al predeterminado del proveedor (`model: null`), confirmado por el host.
    await page.getByRole('button', { name: /^Modelo: por defecto/ }).click();
    await page.getByRole('menuitemradio', { name: 'opus', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Modelo: opus/ })).toBeVisible();
    await page.getByRole('button', { name: /^Modelo: opus/ }).click();
    await page.getByRole('menuitemradio', { name: 'Predeterminado del proveedor', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Modelo: por defecto/ })).toBeVisible();

    // Renombrar desde el menú de la fila (comando `session.rename`): el nombre lo guarda el host.
    await rail.getByRole('option', { name: /^Nueva sesión,/ }).hover();
    await page.getByRole('button', { name: 'Más acciones de Nueva sesión', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Renombrar', exact: true }).click();
    const name = page.getByRole('dialog').getByRole('textbox', { name: 'Nombre de la sesión', exact: true });
    await name.fill('Suma del proyecto');
    await page.getByRole('dialog').getByRole('button', { name: 'Renombrar', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Mensaje para Suma del proyecto', exact: true });
    await expect(field).toBeVisible();

    // Borrador: lo escrito sobrevive a que el nodo deje de pintar su campo (otra sesión, vista alejada).
    await field.fill('borrador que no se pierde');
    await create.click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Opciones de vista/ }).click();
    await page.getByRole('menuitem', { name: /Ajustar todo/ }).click();
    await expect(field).toHaveCount(0);
    await rail.getByRole('option', { name: /^Suma del proyecto,/ }).click();
    await expect(field).toHaveValue('borrador que no se pierde');
    await field.fill('');

    // Subagente: la llamada Agent del host se pinta con su tipo y sus pasos; el medidor trae tokens y coste reales.
    await field.fill('e2e:subagente busca la suma');
    await field.press('Enter');
    await expect(page.getByText('El subagente encontró la suma en sum.mjs.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Explore.*Busca dónde se calcula la suma.*1 paso/ })).toBeVisible();
    await expect(page.getByText('Parte del host aún no representada', { exact: false })).toHaveCount(0);
    await expect(page.locator('[title="Contexto: 12k tokens de 200k · coste acumulado 0.42 USD"]')).toBeVisible();

    // Cola: con el turno en marcha el mensaje espera; se saca para editarlo, vuelve a esperar, y con el turno
    // detenido se envía ya.
    await field.fill('e2e:lento espera');
    await field.press('Enter');
    await expect(page.getByRole('button', { name: 'Detener la respuesta', exact: true })).toBeVisible();
    await field.fill('e2e:eco primero');
    await field.press('Enter');
    const queue = page.getByRole('list', { name: 'Mensajes en espera' });
    await expect(queue.getByText('e2e:eco primero', { exact: true })).toBeVisible();
    await expect(queue.getByRole('button', { name: 'Enviar ahora', exact: true })).toHaveCount(0);
    await queue.getByRole('button', { name: 'Sacar de la espera para editar', exact: true }).click();
    await expect(field).toHaveValue('e2e:eco primero');
    await expect(queue).toHaveCount(0);
    await field.fill('e2e:eco segundo');
    await field.press('Enter');
    await expect(queue.getByText('e2e:eco segundo', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Detener la respuesta', exact: true }).click();
    await queue.getByRole('button', { name: 'Enviar ahora', exact: true }).click();
    await expect(page.getByText('Eco: segundo', { exact: true })).toBeVisible();
    await expect(queue).toHaveCount(0);

    // Conversación nueva (`chat.clear`): el hilo queda vacío en el mismo nodo.
    await page.getByRole('button', { name: 'Acciones de la sesión Suma del proyecto', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Conversación nueva', exact: true }).click();
    await expect(page.getByText('Eco: segundo', { exact: true })).toHaveCount(0);
    await expect(page.getByText('El subagente encontró la suma en sum.mjs.', { exact: true })).toHaveCount(0);

    // Archivar la quita del lienzo y de la barra sin borrarla; restaurar la devuelve, también tras reiniciar el host.
    await page.getByRole('button', { name: 'Acciones de la sesión Suma del proyecto', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Archivar', exact: true }).click();
    await expect(field).toHaveCount(0);
    await expect(rail.getByRole('option', { name: /^Suma del proyecto,/ })).toHaveCount(0);
    const restarting = f.restartHost();
    await expect(page.getByText('Host sin conexión', { exact: false })).toBeVisible();
    await restarting;
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();
    await expect(rail.getByRole('option', { name: /^Suma del proyecto,/ })).toHaveCount(0);
    await rail.getByRole('option', { name: /^Nueva sesión,/ }).click();
    await page.getByRole('button', { name: 'Acciones de la sesión Nueva sesión', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Archivadas (1)', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restaurar Suma del proyecto', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(rail.getByRole('option', { name: /^Suma del proyecto,/ })).toBeVisible();

    expect(errors).toEqual([]);
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
