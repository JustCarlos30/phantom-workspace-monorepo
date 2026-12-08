// Medición del lienzo en Electron con muchas sesiones largas: fotogramas al desplazar y al hacer zoom, y con una
// sesión transmitiendo mientras las demás están montadas. No es una spec (no la corre `npm run test:e2e`).
//
//   npm run build -w phantom-desktop
//   PHANTOM_E2E_HOST_ROOT=<checkout del host> node e2e/bench-canvas.mjs 50
//
// Host aislado y CLI doble (`scripts/bench-host.mjs`): no toca el host de quien lo corre ni gasta modelos.
// `PHANTOM_BENCH_MAIN`: el `out/main/index.js` de otro checkout, para comparar versiones con el mismo banco.
// La ventana tiene que estar a la vista: una ventana tapada no pinta y los fotogramas no dicen nada.
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { syntheticHost } from '../scripts/bench-host.mjs';
import { launch } from './launch.mjs';

const count = Number(process.argv[2] ?? 50);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const host = await syntheticHost(count);
const profile = path.join(host.home, 'electron'), harness = path.join(host.home, 'harness');
await mkdir(profile); await mkdir(harness);
const env = {
  ...host.env, PHANTOM_HOME: harness, PHANTOM_HOST_SOCKET: host.socket, PHANTOM_WORKSPACE: host.project, PHANTOM_DESKTOP_SHELL: 'off', PHANTOM_DESKTOP_DATA: profile,
  ...(process.env.DISPLAY ? { DISPLAY: process.env.DISPLAY } : {}), ...(process.env.WAYLAND_DISPLAY ? { WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY } : {}), ...(process.env.XDG_RUNTIME_DIR ? { XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR } : {}),
};
const rows = [];
let app, why;
try {
  const started = Date.now();
  const launched = await launch({ env }, process.env.PHANTOM_BENCH_MAIN ? { args: [process.env.PHANTOM_BENCH_MAIN] } : {});
  app = launched.app;
  const { page } = launched;
  const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
  await rail.getByRole('option', { name: /^Sesión 1,/ }).waitFor({ timeout: 120000 });
  console.log(`${count} sesiones a la vista en la barra a los ${((Date.now() - started) / 1000).toFixed(1)} s de lanzar la app`);
  await page.evaluate(() => {
    const long = []; new PerformanceObserver(list => { for (const entry of list.getEntries()) long.push(entry.duration); }).observe({ type: 'longtask', buffered: false });
    window.__bench = {
      frames(ms) {
        return new Promise(resolve => {
          const deltas = [], from = long.length; let last = performance.now(); const start = last;
          const tick = now => { deltas.push(now - last); last = now; if (now - start < ms) requestAnimationFrame(tick); else resolve({ deltas, long: long.slice(from) }); };
          requestAnimationFrame(tick);
        });
      },
    };
  });
  const cells = () => page.evaluate(() => (window.__phantomCells ? { built: window.__phantomCells.built, reused: window.__phantomCells.reused } : null));
  const measure = async (name, ms, action) => {
    const mounted = await page.locator('[data-canvas-node]').count(), before = await cells();
    const sampling = page.evaluate(duration => window.__bench.frames(duration), ms);
    await action();
    const { deltas, long } = await sampling, after = await cells();
    const sorted = [...deltas].sort((a, b) => a - b), total = deltas.reduce((sum, value) => sum + value, 0);
    rows.push({
      escena: name, nodosMontados: mounted, fps: +(deltas.length / (total / 1000)).toFixed(1), p95ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1), peorMs: +sorted.at(-1).toFixed(1),
      fotogramasLargos: deltas.filter(value => value > 34).length, tareasLargas: long.length, bloqueoMs: +long.reduce((sum, value) => sum + Math.max(0, value - 50), 0).toFixed(0),
      ...(before && after ? { nodosConstruidos: after.built - before.built, nodosReutilizados: after.reused - before.reused } : {}),
    });
  };
  const size = page.viewportSize();
  const centre = async () => { await page.mouse.move(size.width / 2 + 120, size.height / 2); };
  const pan = async () => { await centre(); for (let i = 0; i < 150; i++) { await page.mouse.wheel(i % 60 < 30 ? 30 : -30, i % 40 < 20 ? 24 : -24); await wait(16); } };
  const zoom = async () => { await centre(); await page.keyboard.down('Control'); try { for (let i = 0; i < 150; i++) { await page.mouse.wheel(0, i % 50 < 25 ? -20 : 20); await wait(16); } } finally { await page.keyboard.up('Control'); } };
  const fitAll = async () => { await page.getByRole('button', { name: /Opciones de vista/ }).click(); await page.getByRole('menuitem', { name: /Ajustar todo/ }).click(); await wait(800); };
  const stream = nodeId => async () => { await host.invoke('chat.send', { workspaceId: host.workspaceId, nodeId, text: 'banco:flujo 75' }); await wait(3600); };

  await fitAll();
  await measure('vista general: reposo', 2000, () => wait(2000));
  await measure('vista general: desplazar', 3000, pan);
  await measure('vista general: zoom', 3000, zoom);
  await fitAll();
  await measure('vista general: una sesión transmite (75 trozos en 3 s)', 4200, stream(host.ids[0]));
  await rail.getByRole('option', { name: /^Sesión 2,/ }).click(); await wait(1200);
  await measure('de cerca: desplazar', 3000, pan);
  await rail.getByRole('option', { name: /^Sesión 2,/ }).click(); await wait(1200);
  await measure('de cerca: transmite la sesión abierta', 4200, stream(host.ids[1]));
  await measure('de cerca: transmite otra sesión', 4200, stream(host.ids[Math.min(count - 1, 25)]));
  // `PHANTOM_BENCH_PROFILE=1`: perfil de CPU del renderer mientras transmite otra sesión (mejor con un build sin minificar).
  if (process.env.PHANTOM_BENCH_PROFILE) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
    await stream(host.ids[Math.min(count - 1, 26)])();
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map(), step = profile.timeDeltas ?? [], byId = new Map(profile.nodes.map(node => [node.id, node]));
    profile.samples.forEach((id, index) => { const frame = byId.get(id).callFrame, key = `${frame.functionName || '(anónima)'} ${frame.url.split('/').at(-1)}:${frame.lineNumber}`; self.set(key, (self.get(key) ?? 0) + (step[index] ?? 0) / 1000); });
    console.log('Perfil (ms propios, los 25 primeros):'); for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${ms.toFixed(0).padStart(6)}  ${key}`);
  }
  why = await page.evaluate(() => window.__phantomCells?.changed ?? null);
} finally {
  await app?.close().catch(() => {}); await host.close();
}
console.table(rows);
if (why) console.log(`Qué obligó a construir nodos (posición en la lista de \`cells\` de Mesa.tsx → veces): ${JSON.stringify(why)}`);
console.log(JSON.stringify({ fecha: new Date().toISOString(), sesiones: count, main: process.env.PHANTOM_BENCH_MAIN ?? 'este checkout', filas: rows }));
process.exit(0);
