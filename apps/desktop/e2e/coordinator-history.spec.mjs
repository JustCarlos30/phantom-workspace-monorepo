import { test, expect } from '@playwright/test';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

// La isla de Phantom contra el host real: el agente ve en su siguiente turno qué pasó con sus órdenes, la
// respuesta en curso se detiene desde el campo y, al reabrir la app, el historial sale del hilo del host.
// Solo el modelo es un doble (e2e/provider-coordinator.mjs).
test('Phantom recibe el resultado de sus órdenes, se deja detener y recupera su historial al reabrir', async () => {
  const f = await fixture();
  let app;
  try {
    let started = await launch(f); app = started.app;
    let page = started.page;
    const { errors } = started;
    const field = () => page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Host conectado', { exact: false })).toBeVisible();

    // Dos órdenes: ajustar la vista (se hace) y abrir una sesión que no existe (falla, y la mesa lo dice).
    await field().fill('e2e:ajusta la vista');
    await field().press('Enter');
    await expect(page.getByText('Ajusto la vista.', { exact: true })).toBeVisible();
    await expect(page.getByText('Esa sesión no está en la mesa', { exact: false })).toBeVisible();

    // En el turno siguiente el agente recibe lo que pasó con cada una, sin que nadie se lo cuente a mano.
    await field().fill('e2e:resultados');
    await field().press('Enter');
    await expect(page.getByText('Resultados: view.fit=hecha | session.open=falló: Esa sesión no está en la mesa', { exact: true })).toBeVisible();

    // Mientras responde, el botón del campo detiene el turno en el host.
    await field().fill('e2e:lento');
    await field().press('Enter');
    const stop = page.getByRole('button', { name: 'Detener a Phantom', exact: true });
    await expect(stop).toBeEnabled();
    await stop.click();
    await expect(page.getByText(/La respuesta se detuvo\.|Phantom se detuvo antes de responder\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar a Phantom', exact: true })).toBeVisible();

    // Reabrir la app: la lista ya no empieza vacía; trae lo pedido y lo respondido, sin el protocolo.
    let process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
    started = await launch(f, { errors }); app = started.app; page = started.page;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    const log = page.getByRole('region', { name: 'Lo que has pedido', exact: true });
    await expect(log.getByText('e2e:ajusta la vista', { exact: true })).toBeVisible();
    await expect(log.getByText(/^Ajusto la vista\./)).toBeVisible();
    await expect(log.getByText('Resultados: view.fit=hecha | session.open=falló: Esa sesión no está en la mesa', { exact: true })).toBeVisible();
    await expect(page.getByText('mesa-estado')).toHaveCount(0);
    await expect(page.getByText('phantom-mesa')).toHaveCount(0);

    expect(errors).toEqual([]);
    process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
