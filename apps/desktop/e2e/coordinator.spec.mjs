import { test, expect } from '@playwright/test';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

// El coordinador contra el host real: conversación principal del proyecto, órdenes de mesa con aprobación y
// compactación por el uso de contexto que reporta el motor. Solo el modelo es un doble (e2e/provider.mjs).
test('Phantom conversa, mueve la mesa con órdenes reales, pide el sí para cerrar y compacta su hilo', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();

    const phantom = page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    await phantom.fill('Prepara el despliegue');
    await phantom.press('Enter');
    // La respuesta es la del agente en el host, sin el bloque de órdenes; la sesión la crea el host de verdad.
    await expect(page.getByText('Abro una sesión para el despliegue.', { exact: true })).toBeVisible();
    await expect(page.getByText('phantom-mesa')).toHaveCount(0);
    const session = page.getByRole('textbox', { name: 'Mensaje para Plan de despliegue', exact: true });
    await expect(session).toBeVisible();

    // El motor reportó 170 000 de 200 000: pasa el umbral, consolida, reinicia el hilo y vuelve a empezar bajo.
    await expect(page.getByText('Contexto de Phantom: 1 %', { exact: false })).toBeVisible({ timeout: 30000 });

    // La sesión nueva quedó seleccionada: el campo vuelve a Phantom para el siguiente pedido.
    await page.getByRole('button', { name: 'Quitar Plan de despliegue: pedir a Phantom', exact: true }).click();
    await phantom.fill('Cierra la sesión del despliegue');
    await phantom.press('Enter');
    await expect(page.getByText('Cierro la sesión del despliegue cuando me digas.', { exact: false })).toBeVisible();
    await expect(page.getByText('No ejecuté parte de lo pedido: Orden desconocida: shell.run.', { exact: false })).toBeVisible();
    // Cerrar espera el sí: hasta pulsarlo la sesión sigue en la mesa.
    const approve = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
    await expect(approve).toBeVisible();
    await expect(session).toHaveCount(1);
    await approve.click();
    await expect(session).toHaveCount(0);

    // El hilo vive en el host: al reiniciarlo, la conversación sigue disponible y no reaparece la sesión cerrada.
    const restarting = f.restartHost();
    await expect(page.getByText('Phantom sin conexión', { exact: false })).toBeVisible();
    await restarting;
    await expect(page.getByText('Contexto de Phantom: 1 %', { exact: false })).toBeVisible({ timeout: 20000 });
    await expect(session).toHaveCount(0);
    expect(errors).toEqual([]);
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
