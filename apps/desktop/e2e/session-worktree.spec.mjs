import { test, expect } from '@playwright/test';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';
import { hostProject, hostRpc } from './host-rpc.mjs';

test.setTimeout(120_000);

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', ...args], { encoding: 'utf8' }).trim();
/** Pulsa con el teclado: no depende de qué parte del nodo tapen la isla o el dock a este zoom. */
const press = async (page, button) => { await button.focus(); await page.keyboard.press('Enter'); };

/**
 * `npm` de mentira en el PATH del host aislado: el host lo lanza de verdad para `npm ci` en el worktree, pero
 * la prueba decide cuándo termina y cómo (un archivo con `ok` o `fail`). Sin red ni registro de paquetes.
 */
async function fakeNpm(f) {
  const verdict = path.join(f.home, 'npm-veredicto'), runs = path.join(f.home, 'npm-corridas');
  const file = path.join(f.home, 'bin', 'npm');
  await writeFile(file, `#!${process.execPath}
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(runs)}, process.cwd() + ' ' + process.argv.slice(2).join(' ') + '\\n');
console.log('instalando paquetes de prueba');
const wait = () => {
  if (!existsSync(${JSON.stringify(verdict)})) return setTimeout(wait, 40);
  const verdict = readFileSync(${JSON.stringify(verdict)}, 'utf8').trim(); rmSync(${JSON.stringify(verdict)});
  if (verdict !== 'ok') { console.error('npm error el lock no coincide con package.json'); process.exit(1); }
  mkdirSync('node_modules', { recursive: true }); writeFileSync('node_modules/.package-lock.json', '{}');
  console.log('added 0 packages'); process.exit(0);
};
wait();
`);
  await chmod(file, 0o700);
  return { decide: value => writeFile(verdict, value), runs: async () => (await readFile(runs, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean) };
}

async function openProject(app, page, f) {
  await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
  await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
  await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
  await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
  await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
}

// Una sesión creada en la interfaz contra el host real: worktree y rama propios, la instalación de dependencias
// del worktree a la vista (con fallo y reintento), una tarea registrada desde esa copia y el cierre que la libera.
test('sesión nueva: nace con worktree y rama, enseña la instalación y su fallo, sus tareas se ven y al cerrar se libera', async () => {
  const f = await fixture();
  let app;
  try {
    // Un proyecto Node: con `package.json` y su lock, el host instala dependencias en cada worktree nuevo.
    await writeFile(path.join(f.project, 'package.json'), '{"name":"proyecto-e2e","version":"1.0.0","private":true}\n');
    await writeFile(path.join(f.project, 'package-lock.json'), '{"name":"proyecto-e2e","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"proyecto-e2e","version":"1.0.0"}}}\n');
    await writeFile(path.join(f.project, '.gitignore'), 'node_modules\n');
    git(f.project, 'add', '.'); git(f.project, 'commit', '-qm', 'proyecto node');
    const npm = await fakeNpm(f);

    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await openProject(app, page, f);

    const before = Date.now();
    await page.getByRole('region', { name: 'Crear' }).getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    test.info().annotations.push({ type: 'medida', description: `sesión con worktree lista para escribir en ${Date.now() - before} ms` });

    // El host le dio copia y rama propias, y un PTY que acompaña a esa copia (lo mismo que hacía la app anterior).
    const project = await hostProject(f, 'proyecto-e2e');
    const node = project.nodes.find(item => item.title === 'Nueva sesión');
    const tree = node.data.worktree.path, branch = node.data.worktree.branch;
    expect(branch).toBe(`phantom/terminal-${node.id}`);
    expect(node.data.cwd).toBe(tree);
    expect(git(tree, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(branch);
    expect(git(f.project, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    const ptys = await hostRpc(f.env.PHANTOM_HOST_SOCKET, 'terminal.list', { workspaceId: project.id });
    expect(ptys.filter(item => item.nodeId === node.id).map(item => item.status)).toEqual(['running']);
    // Sigue siendo una conversación: no aparece además como terminal en el lienzo.
    await expect(page.locator('[data-terminal-node]')).toHaveCount(0);

    // Mientras el host instala, el nodo lo dice con la última línea de `npm ci`.
    const sessionNode = page.locator(`[data-task-id="${node.id}"]`);
    const band = sessionNode.locator('[data-setup-band]');
    await expect(band).toHaveAttribute('data-state', 'installing');
    await expect(band.getByText('Instalando dependencias en su copia', { exact: true })).toBeVisible();
    await expect(band.getByText('instalando paquetes de prueba', { exact: true })).toBeVisible();
    expect((await npm.runs())[0]).toMatch(new RegExp(`^${tree.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ci `));

    // Falla: la banda se queda, con el motivo y «Reintentar».
    await npm.decide('fail');
    await expect(band).toHaveAttribute('data-state', 'failed');
    await expect(band.getByText('No se instalaron las dependencias de su copia', { exact: true })).toBeVisible();
    await expect(band.getByText('npm ci terminó con 1', { exact: true })).toBeVisible();

    // Reintentar repite la instalación en el host (`terminal.setup.retry`); al terminar bien, la banda se va.
    await press(page, band.getByRole('button', { name: 'Reintentar', exact: true }));
    await expect(band).toHaveAttribute('data-state', 'installing');
    await expect.poll(async () => (await npm.runs()).length).toBe(2);
    await npm.decide('ok');
    await expect(band).toHaveCount(0);
    expect(existsSync(path.join(tree, 'node_modules', '.package-lock.json'))).toBe(true);
    expect(existsSync(path.join(f.project, 'node_modules'))).toBe(false);

    // Una tarea del harness registrada desde la copia de la sesión (su `workspace` es el worktree) es del mismo
    // proyecto Git: la mesa la lista junto a las del checkout principal.
    const contract = path.join(f.home, 'contrato-worktree.json');
    await writeFile(contract, JSON.stringify({ goal: 'Tarea registrada desde la copia de la sesión', lane: 'direct', workspace: tree, scope: ['sum.mjs'], checks: [{ name: 'Suma', argv: [process.execPath, 'check.mjs'] }] }));
    const task = JSON.parse(execFileSync(process.execPath, [f.env.PHANTOM_CLI, 'create', contract, '--data', f.env.PHANTOM_HOME, '--json'], { cwd: tree, env: f.env, encoding: 'utf8' }));
    await expect(page.locator(`[data-task-id="${task.id}"]`)).toBeAttached();

    const rail = page.getByRole('navigation', { name: 'Resumen del espacio' });
    const closeFromRail = async () => {
      await rail.getByRole('option', { name: /^Nueva sesión,/ }).hover();
      await page.getByRole('button', { name: 'Más acciones de Nueva sesión', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Cerrar sesión', exact: true }).click();
    };

    // Con cambios sin incorporar, cerrar pregunta antes y dice qué se queda en disco: la rama y la carpeta.
    // «Volver» no cierra nada.
    await writeFile(path.join(tree, 'pendiente.txt'), 'sin incorporar\n');
    await closeFromRail();
    const ask = page.getByRole('alertdialog', { name: '¿Cerrar «Nueva sesión» con cambios sin incorporar?' });
    await expect(ask).toContainText('Tiene 1 archivo con cambios sin incorporar, sin registrar.');
    await expect(ask).toContainText(branch);
    await expect(ask).toContainText(tree);
    await ask.getByRole('button', { name: 'Volver', exact: true }).click();
    await expect(ask).toHaveCount(0);
    await expect(sessionNode).toHaveCount(1);
    expect((await hostProject(f, 'proyecto-e2e')).nodes.some(item => item.id === node.id)).toBe(true);
    // «Revisar cambios» abre la revisión de esa sesión en vez de cerrarla.
    await closeFromRail();
    await ask.getByRole('button', { name: 'Revisar cambios', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Revisión de Nueva sesión' });
    await expect(sheet.getByRole('region', { name: 'pendiente.txt', exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Cerrar la revisión (Esc)', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(sessionNode).toHaveCount(1);
    await rm(path.join(tree, 'pendiente.txt'));

    // Sin cambios, cerrar no pregunta: termina su PTY y, como no hay nada que perder, el host retira la copia y la rama.
    await closeFromRail();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(sessionNode).toHaveCount(0);
    await expect.poll(() => existsSync(tree)).toBe(false);
    expect(git(f.project, 'branch', '--list', branch)).toBe('');
    expect((await hostRpc(f.env.PHANTOM_HOST_SOCKET, 'terminal.list', { workspaceId: project.id })).filter(item => item.status === 'running')).toEqual([]);
    expect(errors).toEqual([]);
    const process_ = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process_.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});

/** Arrastra con eventos de puntero entregados al elemento (como `layout.spec.mjs`). Con Alt, sin imán. */
async function drag(page, locator, dx, dy) {
  const box = await locator.boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await locator.dispatchEvent('pointerdown', { button: 0, clientX: from.x, clientY: from.y, pointerId: 1, isPrimary: true });
  await page.evaluate(([x, y, mx, my]) => {
    const send = (type, px, py) => window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: px, clientY: py, altKey: true, pointerId: 1, isPrimary: true }));
    for (let step = 1; step <= 5; step += 1) send('pointermove', x + (mx * step) / 5, y + (my * step) / 5);
    send('pointerup', x + mx, y + my);
  }, [from.x, from.y, dx, dy]);
}
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// Las terminales tienen caja en el host como las sesiones: nacen en un hueco, se mueven y se redimensionan.
test('terminal: nace en un hueco libre, se mueve por su cabecera y se redimensiona; el host guarda su caja', async () => {
  const f = await fixture();
  let app;
  try {
    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    const dock = page.getByRole('region', { name: 'Crear' });
    await dock.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mensaje para Nueva sesión', exact: true })).toBeVisible();
    await dock.getByRole('button', { name: 'Terminal', exact: true }).click();
    await expect(page.locator('[data-terminal-node]')).toHaveCount(1);

    const nodes = async () => {
      const all = (await hostProject(f, 'inicio-e2e')).nodes.filter(item => item.type === 'terminal');
      return { session: all.find(item => item.data.chat), terminal: all.find(item => !item.data.chat) };
    };
    await expect.poll(async () => Boolean((await nodes()).terminal)).toBe(true);
    const born = await nodes();
    expect([born.terminal.width, born.terminal.height]).toEqual([680, 520]);
    expect(overlap(born.terminal, born.session), 'la terminal no nace encima de la sesión').toBe(false);

    // El marco es el de las sesiones: cabecera para mover, esquina para el tamaño.
    const frame = page.locator(`[data-canvas-session="${born.terminal.id}"]`);
    await expect(frame).toHaveCount(1);
    const zoom = Number((await page.getByRole('button', { name: /^Zoom / }).getAttribute('aria-label')).match(/Zoom (\d+)/)[1]) / 100;
    await drag(page, frame.locator('header h3').first(), 120, 90);
    await expect.poll(async () => (await nodes()).terminal.x).not.toBe(born.terminal.x);
    const moved = (await nodes()).terminal;
    expect(Math.abs(moved.x - born.terminal.x - 120 / zoom)).toBeLessThanOrEqual(2);
    expect(Math.abs(moved.y - born.terminal.y - 90 / zoom)).toBeLessThanOrEqual(2);

    await drag(page, frame.getByRole('separator', { name: 'Cambiar el tamaño de Terminal 1' }), 100, 60);
    await expect.poll(async () => (await nodes()).terminal.width).not.toBe(680);
    const sized = (await nodes()).terminal;
    expect(Math.abs(sized.width - 680 - 100 / zoom)).toBeLessThanOrEqual(2);
    expect(Math.abs(sized.height - 520 - 60 / zoom)).toBeLessThanOrEqual(2);
    expect([sized.x, sized.y]).toEqual([moved.x, moved.y]);
    // Mover no toca el proceso ni su copia: el nodo conserva sesión PTY y rama.
    expect(sized.data.sessionId).toBe(born.terminal.data.sessionId);
    expect(sized.data.worktree.branch).toBe(`phantom/terminal-${born.terminal.id}`);
    // El nodo pintado ocupa la caja guardada.
    const painted = await frame.boundingBox();
    expect(Math.abs(painted.width - sized.width * zoom)).toBeLessThanOrEqual(3);
    expect(Math.abs(painted.height - sized.height * zoom)).toBeLessThanOrEqual(3);

    // Quitar del lienzo una terminal con cambios sin incorporar también pregunta; al confirmar, el nodo se va y
    // el host deja en disco la copia y la rama, que es lo que el diálogo dijo.
    const kept = sized.data.worktree;
    await writeFile(path.join(kept.path, 'pendiente.txt'), 'sin incorporar\n');
    await press(page, page.locator('[data-terminal-node]').getByRole('button', { name: 'Más acciones de Terminal 1', exact: true }));
    await page.getByRole('menuitem', { name: 'Terminar y quitar del lienzo', exact: true }).click();
    const ask = page.getByRole('alertdialog', { name: '¿Cerrar «Terminal 1» con cambios sin incorporar?' });
    await expect(ask).toContainText(kept.branch);
    await expect(ask).toContainText(kept.path);
    await expect(ask.getByRole('button', { name: 'Revisar cambios', exact: true })).toHaveCount(0);
    await ask.getByRole('button', { name: 'Cerrar y dejar en disco', exact: true }).click();
    await expect(page.locator('[data-terminal-node]')).toHaveCount(0);
    await expect.poll(async () => (await nodes()).terminal).toBeUndefined();
    expect(existsSync(path.join(kept.path, 'pendiente.txt'))).toBe(true);
    expect(git(f.initial, 'branch', '--list', kept.branch)).toContain(kept.branch);
    expect(errors).toEqual([]);
    const process_ = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process_.exitCode).toBe(0);
  } finally { await app?.close(); await f.close(); }
});
