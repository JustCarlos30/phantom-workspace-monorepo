import { _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

/** El tamaño con el que nace la ventana en producción (`createWindow` en `src/main/index.ts`). */
export const VIEWPORT = { width: 1440, height: 900 };
const MAIN = new URL('../out/main/index.js', import.meta.url).pathname;
/**
 * Sin ventana en el escritorio: Chromium pinta en su plataforma sin pantalla y la suite no roba foco ni recoloca
 * las ventanas de quien esté trabajando. `PHANTOM_E2E_HEADED=1` la enseña para depurar.
 */
const HIDDEN = process.env.PHANTOM_E2E_HEADED === '1' ? [] : ['--ozone-platform=headless'];

/**
 * Fija el viewport de una ventana sin pasar por el gestor de ventanas: en un escritorio en mosaico (Hyprland)
 * la ventana mide lo que le toque según cuántas haya abiertas y cambia cada vez que otra aparece o se cierra, y
 * `BrowserWindow.setSize` se ignora. `page.setViewportSize` emula las métricas por CDP en la sesión del propio
 * Playwright: el renderer ve el tamaño pedido, y el ratón, el teclado y las capturas usan esas coordenadas.
 * No abrir una sesión CDP aparte para `Emulation.setDeviceMetricsOverride`: una captura de pantalla que coincide
 * con un cambio de tamaño de la ventana la deja sin efecto.
 */
export async function fixViewport(page, size = VIEWPORT) {
  await page.setViewportSize(size);
  // Con el zoom de Ajustes el renderer mide el viewport dividido por el factor: se compara en píxeles de dispositivo.
  await page.waitForFunction(({ width, height }) => Math.abs(window.innerWidth * window.devicePixelRatio - width) < 2 && Math.abs(window.innerHeight * window.devicePixelRatio - height) < 2, size);
}

/**
 * El único arranque de Electron de la suite: la app compilada, la primera ventana con viewport fijo, tema oscuro
 * y movimiento reducido, y los errores del renderer recogidos. `args` y `executablePath` solo los cambia la
 * prueba del shell (carpeta de la app o ejecutable empaquetado). Al relanzar, `errors` acumula sobre la lista anterior.
 */
export async function launch(f, { env = f.env, args = [MAIN], executablePath = require('electron'), viewport = VIEWPORT, errors = [] } = {}) {
  const app = await electron.launch({ executablePath, args: ['--no-sandbox', ...HIDDEN, ...args], env });
  try {
    const page = await app.firstWindow();
    page.on('pageerror', error => { errors.push(error.message); console.error(`Renderer E2E: ${error.message}`); });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await fixViewport(page, viewport);
    return { app, page, errors };
  } catch (error) { await app.close().catch(() => {}); throw error; }
}
