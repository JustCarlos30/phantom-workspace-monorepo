import { test, expect } from '@playwright/test';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

// El campo de Phantom como paleta: al escribir sugiere a dónde ir con lo que la mesa ya tiene y elegir una
// sugerencia navega sin enviar nada al agente. Host y harness reales y aislados; aquí no responde ningún modelo.
test('paleta: el campo sugiere sesiones, objetos y proyectos y va a ellos sin gastar un turno', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await expect(page.getByText('Host conectado', { exact: false }).first()).toBeVisible();
    const dock = page.getByRole('region', { name: 'Crear' });
    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    await dock.getByRole('button', { name: 'Nota', exact: true }).click();
    const note = page.getByRole('textbox', { name: /^Nota / });
    await note.fill('Recordatorio de la suma');
    await page.keyboard.press('Escape');
    // Otro proyecto conocido por el host, para poder ir a él.
    await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitemradio', { name: /inicio-e2e/ }).or(page.getByRole('menuitem', { name: /inicio-e2e/ })).first().click();
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();

    // Ctrl K (palette.open) enfoca el campo; con la sesión elegida el campo es suyo: se vuelve a Phantom.
    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    await rail.getByRole('option', { name: /^Nueva sesión,/ }).click();
    await page.getByRole('button', { name: 'Quitar Nueva sesión: pedir a Phantom', exact: true }).click();
    const composer = page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    await composer.click();
    const places = page.getByRole('listbox', { name: 'Ir a' });

    // Una letra no sugiere; al escribir más aparecen la sesión y, por su texto, la nota.
    await composer.pressSequentially('n');
    await expect(places).toHaveCount(0);
    await composer.pressSequentially('ueva');
    await expect(places.getByRole('option', { name: /^Ir a Nueva sesión/ })).toBeVisible();
    await composer.fill('recordatorio');
    await expect(places.getByRole('option', { name: /^Ir a Recordatorio de la suma/ })).toHaveAccessibleName(/Nota, Objeto$/);
    await composer.fill('proyecto-e');
    await expect(places.getByRole('option', { name: /^Ir a proyecto-e2e/ })).toHaveAccessibleName(/main, Proyecto$/);

    // Elegir la sesión con el teclado va a ella: queda elegida, el campo se vacía y Phantom no recibió ningún turno.
    await composer.fill('nueva ses');
    await expect(places.getByRole('option', { name: /^Ir a Nueva sesión/ })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const own = page.getByRole('combobox', { name: 'Pide a Nueva sesión o escribe / para un comando', exact: true });
    await expect(own).toBeVisible();
    await expect(own).toHaveValue('');
    expect((await page.evaluate(() => window.phantom.coordinator.snapshot()))?.chat?.messages ?? []).toEqual([]);

    // La barra sigue siendo de los comandos, y un proyecto sugerido cambia de proyecto.
    await page.getByRole('button', { name: 'Quitar Nueva sesión: pedir a Phantom', exact: true }).click();
    await composer.click(); await composer.pressSequentially('/contex');
    await expect(page.getByRole('listbox', { name: 'Comandos' }).getByRole('option', { name: /^Contexto/ })).toBeVisible();
    await composer.fill('proyecto-e2');
    await places.getByRole('option', { name: /^Ir a proyecto-e2e/ }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();

    expect(errors).toEqual([]);
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
