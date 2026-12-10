import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

// Configurador de modelos contra el host real aislado: el proyecto abierto no tiene phantom.models.json, se crea
// desde la ventana, un error de la regla del harness impide guardar y lo válido se escribe en la raíz del repo.
test('Modelos: crea phantom.models.json, enseña los errores del harness en línea y no guarda nada inválido', async () => {
  test.setTimeout(120000);
  const f = await fixture();
  let app;
  try {
    let page, errors;
    ({ app, page, errors } = await launch(f));
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    const settings = page.getByRole('dialog', { name: 'Ajustes' });
    await expect(settings).toBeVisible();
    await settings.getByRole('navigation', { name: 'Secciones de ajustes' }).getByRole('option', { name: 'Modelos' }).click();
    const status = settings.getByRole('status');
    const save = settings.getByRole('button', { name: 'Guardar', exact: true });

    await expect(settings.getByText('140k tokens por sesión')).toBeVisible();
    await settings.getByRole('button', { name: 'Empezar con Claude Code' }).click();
    await expect(status).toHaveText('Cambios sin guardar en Modelos.');

    // Judge barato más fuerte que el del carril: el harness lo rechaza al cargar, aquí no se puede guardar.
    await settings.locator('label', { has: page.getByRole('switch', { name: 'Judge barato primero', exact: true }) }).first().click();
    await settings.getByRole('button', { name: 'Judge barato: haiku' }).click();
    await page.getByRole('searchbox', { name: 'Buscar modelo' }).fill('opus');
    await page.getByRole('option', { name: /^opus/ }).click();
    await expect(settings.getByText(/El judge barato \(tier 3\) no puede ser más fuerte que el del carril \(tier 2\)/)).toBeVisible();
    await expect(status).toHaveText('Modelos tiene errores: corrígelos para guardar.');
    await expect(save).toBeDisabled();

    await settings.getByRole('button', { name: 'Judge barato: opus' }).click();
    await page.getByRole('option', { name: /^haiku/ }).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(status).toHaveText('Guardado.');

    const written = JSON.parse(await readFile(path.join(f.initial, 'phantom.models.json'), 'utf8'));
    expect(written.lanes.direct.judge).toMatchObject({ model: 'sonnet', cascade: { first: { model: 'haiku' } } });
    expect(written.planner).toEqual({ model: 'haiku', variant: 'low' });
    expect(errors).toEqual([]);
  } finally {
    await app?.close().catch(() => {});
    await f.close();
  }
});
