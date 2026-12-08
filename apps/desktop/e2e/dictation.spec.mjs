import { test, expect } from '@playwright/test';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

const MAIN = new URL('../out/main/index.js', import.meta.url).pathname;

// Dictado al campo con foco (Ctrl+Shift+M). Se sustituyen dos cosas del equipo, no de la app: el micrófono (el
// dispositivo falso de Chromium) y el motor whisper.cpp (sus dos canales IPC devuelven un texto fijo). El atajo,
// el destino fijado, la escritura en el campo, en la nota y en el PTY de la terminal son los reales.
test('Ctrl+Shift+M dicta en el campo con foco: campo de Phantom, nota y terminal; Esc cancela', async () => {
  test.setTimeout(120000);
  const f = await fixture();
  let app;
  try {
    const started = await launch(f, { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', MAIN] }); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    const engine = text => app.evaluate(({ ipcMain }, heard) => {
      for (const channel of ['voice:status', 'voice:transcribe']) ipcMain.removeHandler(channel);
      ipcMain.handle('voice:status', () => ({ ready: true, engine: 'whisper.cpp', model: 'doble' }));
      ipcMain.handle('voice:transcribe', () => heard);
    }, text);
    const status = page.getByRole('status').filter({ hasText: /dictar|Dictando|dictado/i });
    let saying = '';
    const say = async text => { saying = text.split('\n')[0]; await engine(text); };
    /** Empieza un dictado y espera al primer avance del motor: el pitido del micrófono falso ya se oyó. */
    const dictate = async () => {
      await page.keyboard.press('Control+Shift+M');
      await expect(status).toContainText(/Dictando en .+\. Ctrl\+Shift\+M termina y lo escribe; Esc cancela\./);
      await expect(status).toContainText(saying, { timeout: 20000 });
    };

    // Sin un campo con foco no se abre el micrófono: se dice dónde poner el cursor.
    await page.locator('body').click({ position: { x: 700, y: 300 } });
    await page.keyboard.press('Control+Shift+M');
    await expect(page.getByText('Pon el cursor en un campo de texto, una nota o una terminal y pulsa Ctrl+Shift+M.', { exact: false })).toBeVisible();
    await expect(status).toHaveCount(0);

    // Campo de Phantom: lo dictado entra donde estaba el cursor, separado de lo escrito, y no se envía.
    await say('texto dictado');
    const composer = page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    await composer.click(); await composer.fill('Antes');
    await dictate();
    await expect(status).toContainText('Dictando en Pide a Phantom o escribe / para un comando');
    await page.keyboard.press('Control+Shift+M');
    await expect(composer).toHaveValue('Antes texto dictado');
    await expect(status).toHaveCount(0);
    // Esc cancela: no se escribe nada.
    await dictate();
    await page.keyboard.press('Escape');
    await expect(status).toHaveCount(0);
    await expect(composer).toHaveValue('Antes texto dictado');
    await composer.fill('');

    // Nota: el destino queda fijado al empezar aunque el foco se vaya a otra parte.
    const dock = page.getByRole('region', { name: 'Crear' });
    await dock.getByRole('button', { name: 'Nota', exact: true }).click();
    const note = page.getByRole('textbox', { name: /^Nota / });
    await note.fill('Recordar:');
    await say('revisar la suma');
    await dictate();
    await composer.focus();
    await page.keyboard.press('Control+Shift+M');
    await expect(note).toHaveValue('Recordar: revisar la suma');
    await expect(composer).toHaveValue('');
    await page.keyboard.press('Escape');

    // Terminal: llega al PTY como texto literal, sin Enter. La orden no corre hasta que la persona pulsa Enter.
    await dock.getByRole('button', { name: 'Terminal', exact: true }).click();
    const view = page.getByRole('group', { name: 'Terminal de Terminal 1' });
    await expect(view).toHaveAttribute('data-process', 'running');
    await expect(async () => {
      const box = await view.locator('.xterm-screen').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + Math.min(80, box.height / 2));
      expect(await page.evaluate(() => document.activeElement?.className)).toBe('xterm-helper-textarea');
    }).toPass({ timeout: 10000 });
    await say('echo dictado-$((40+2))\necho otra');
    await dictate();
    await page.keyboard.press('Control+Shift+M');
    await expect(view.locator('.xterm-rows')).toContainText('echo dictado-$((40+2)) echo otra');
    await expect(view.locator('.xterm-rows')).not.toContainText('dictado-42');
    await page.keyboard.press('Enter');
    await expect(view.locator('.xterm-rows')).toContainText('dictado-42 echo otra');

    expect(errors).toEqual([]);
    const process = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
