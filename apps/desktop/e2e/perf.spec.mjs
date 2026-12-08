import { test, expect } from '@playwright/test';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

// Regresión de rendimiento sin tiempos: con varias sesiones en la mesa, un turno entero en una de ellas (mensaje,
// respuesta transmitida, fin) no vuelve a construir el nodo de las demás. Cuenta `cellStats` (`mesa/cells.ts`).
test('un turno en una sesión no vuelve a construir los nodos de las otras', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByText('Host conectado', { exact: false }).first()).toBeVisible();
    const create = page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Nueva sesión', exact: true });
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    for (let count = 1; count <= 3; count++) { await create.click(); await expect(rail.getByRole('option', { name: /^Nueva sesión,/ })).toHaveCount(count); }
    const field = page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true }).last();
    await field.fill('e2e:eco hola desde una');
    // Que la mesa se asiente (lecturas de la creación, cámara) antes de contar.
    const built = () => page.evaluate(() => ({ ...window.__phantomCells.byId }));
    await expect.poll(async () => { const a = await built(); await page.waitForTimeout(1500); return JSON.stringify(a) === JSON.stringify(await built()); }).toBe(true);
    const before = await built();
    expect(Object.keys(before)).toHaveLength(3);
    await field.press('Enter');
    await expect(page.getByText('Eco: hola desde una', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Detener la respuesta', exact: true })).toHaveCount(0);
    await page.waitForTimeout(400);
    const after = await built();
    const rebuilt = Object.keys(after).filter(id => after[id] !== before[id]);
    expect(rebuilt, `nodos reconstruidos: ${JSON.stringify({ before, after })}`).toHaveLength(1);
    expect(errors).toEqual([]);
  } finally { await app?.close().catch(() => {}); await f.close(); }
});
