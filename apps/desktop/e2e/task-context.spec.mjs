import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixture.mjs';
import { launch } from './launch.mjs';

test('contexto real del proyecto y ficha que recupera, verifica y cancela una tarea sin controlador', async () => {
  test.setTimeout(150000);
  const f = await fixture();
  let app, hung;
  try {
    const git = (...args) => execFileSync('git', ['-C', f.project, '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', ...args], { encoding: 'utf8' });
    const phantom = (...args) => JSON.parse(execFileSync(process.execPath, [f.env.PHANTOM_CLI, ...args, '--data', f.env.PHANTOM_HOME], { cwd: f.project, env: f.env, encoding: 'utf8' }));
    // Lo que el harness sabrá del proyecto: un documento que declara su código y dos memorias, una con evidencia.
    await mkdir(path.join(f.project, 'docs'));
    await writeFile(path.join(f.project, 'docs/suma.md'), '---\nsources: [sum.mjs]\n---\n# La suma\n');
    git('add', '.'); git('commit', '-qm', 'documento de la suma');
    const note = path.join(f.home, 'nota.json');
    for (const memory of [
      { key: 'regla.checks', kind: 'rule', title: 'Las sumas se comprueban con check.mjs', body: 'Ningún cambio de la suma entra sin pasar check.mjs.', space: 'project' },
      { key: 'bug.suma.resta', kind: 'fact', title: 'La suma resta en vez de sumar', body: 'sum.mjs devuelve a - b.', evidence: ['sum.mjs'], space: 'project' },
    ]) { await writeFile(note, JSON.stringify(memory)); phantom('memory-add', note, '--workspace', f.project); }

    const started = await launch(f); app = started.app;
    const { page, errors } = started;
    await expect(page.getByRole('button', { name: /inicio-e2e, rama main/ })).toBeVisible();
    await app.evaluate(({ dialog }, directory) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] }); }, f.project);
    await page.getByRole('button', { name: /Cambiar de proyecto/ }).click();
    await page.getByRole('menuitem', { name: 'Abrir carpeta…' }).click();
    await expect(page.getByRole('button', { name: /proyecto-e2e, rama main/ })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir la conversación', exact: true }).click();
    await expect(page.getByText('Harness 0.11.0', { exact: false })).toBeVisible();

    /* ---------- Contexto: lo que el harness tiene del proyecto, leído por MCP ---------- */
    const composer = page.getByRole('combobox', { name: 'Pide a Phantom o escribe / para un comando', exact: true });
    const openContext = async () => {
      await composer.click(); await composer.pressSequentially('/contexto');
      await page.getByRole('option', { name: /^Contexto/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Contexto', exact: true });
      await expect(sheet.getByRole('heading', { name: 'proyecto-e2e', exact: true })).toBeVisible();
      return sheet;
    };
    let sheet = await openContext();
    await expect(sheet.getByText('2 memorias · 0 skills · 0 documentos por actualizar', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /^Vigentes/ })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /La suma resta en vez de sumar/ })).toBeVisible();
    await sheet.getByRole('button', { name: /Las sumas se comprueban con check\.mjs/ }).click();
    await expect(sheet.getByText('Ningún cambio de la suma entra sin pasar check.mjs.', { exact: true })).toBeVisible();
    await expect(sheet.getByText('regla.checks', { exact: true })).toBeVisible();
    // El historial se pide al harness al abrir la entrada.
    await expect(sheet.getByText('Creada.', { exact: false })).toBeVisible();
    await sheet.getByRole('tab', { name: /Documentos/ }).click();
    await expect(sheet.getByText('Toda la documentación con fuentes está al día.', { exact: true })).toBeVisible();
    // Ningún dato de demostración: el proyecto aislado no tiene propuestas ni skills publicadas.
    await expect(sheet.getByText('Por consolidar')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    /* ---------- Una tarea cuyo controlador muere: recuperar → verificar → cancelar desde su ficha ---------- */
    const contract = path.join(f.home, 'contrato-colgado.json'), goal = 'Tarea que pierde su controlador';
    await writeFile(contract, JSON.stringify({ goal, lane: 'direct', workspace: f.project, model: 'claude-code/sonnet', scope: ['sum.mjs'],
      checks: [{ name: 'Suma correcta', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }], budget: { timeoutMs: 120000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } }));
    const task = phantom('create', contract, '--json');
    // Un proveedor que arranca y no responde: el controlador se queda esperándolo y lo matamos sin avisar.
    const bin = path.join(f.home, 'bin-colgado'), marker = path.join(f.home, 'colgado.pid');
    await mkdir(bin);
    await writeFile(path.join(bin, 'claude'), `#!${process.execPath}\nif (process.argv.includes('--version')) { console.log('9.9.9 (Proveedor colgado)'); process.exit(0); }\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, String(process.pid));\nsetInterval(() => {}, 1000);\n`);
    await chmod(path.join(bin, 'claude'), 0o700);
    const controller = spawn(process.execPath, [f.env.PHANTOM_CLI, 'run', task.id, '--model', 'claude-code/sonnet', '--data', f.env.PHANTOM_HOME], { cwd: f.project, env: { ...f.env, PATH: `${bin}${path.delimiter}${f.env.PATH}` }, stdio: 'ignore' });
    await expect.poll(async () => readFile(marker, 'utf8').catch(() => ''), { timeout: 30000 }).not.toBe('');
    hung = Number(await readFile(marker, 'utf8'));
    await page.getByRole('button', { name: /Opciones de vista/ }).click();
    await page.getByRole('menuitem', { name: /Ajustar todo/ }).click();
    await page.locator(`[data-task-id="${task.id}"]`).dblclick();
    await page.getByRole('button', { name: `Ver tarea: ${goal}`, exact: true }).click();
    const ficha = page.getByRole('dialog').filter({ hasText: 'Ficha de la tarea' });
    // Con el controlador vivo, lo único que se ofrece es detenerlo.
    await expect(ficha.getByRole('button', { name: 'Detener', exact: true })).toBeVisible();
    const dead = new Promise(resolve => controller.once('exit', resolve));
    controller.kill('SIGKILL'); await dead;
    // El main revalida las tareas activas cada 15 s: el registro sigue «running», pero su controlador ya no existe.
    await expect(ficha.getByRole('button', { name: 'Recuperar', exact: true })).toBeVisible({ timeout: 40000 });
    await expect(ficha.getByRole('button', { name: 'Detener', exact: true })).toHaveCount(0);
    await ficha.getByRole('button', { name: 'Recuperar', exact: true }).click();
    // `phantom recover` reconcilia el intento: la tarea queda bloqueada y la ficha ofrece comprobar lo que dejó.
    await expect(ficha.getByRole('button', { name: 'Verificar', exact: true })).toBeVisible({ timeout: 40000 });
    await expect(ficha.getByText('Bloqueada', { exact: true }).first()).toBeVisible();
    await ficha.getByRole('button', { name: 'Verificar', exact: true }).click();
    // La suma sigue mal: la verificación falla y el paso siguiente pasa a ser un intento nuevo.
    await expect(ficha.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible({ timeout: 40000 });
    await expect(ficha.getByRole('button', { name: 'Verificar', exact: true })).toHaveCount(0);
    // Cancelar es destructivo: pide confirmación y se puede volver atrás.
    await ficha.getByRole('button', { name: 'Cancelar tarea', exact: true }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByText(/queda cancelada y no vuelve a ejecutarse/)).toBeVisible();
    await confirm.getByRole('button', { name: 'Volver', exact: true }).click();
    await expect(ficha.getByText('Bloqueada', { exact: true }).first()).toBeVisible();
    await ficha.getByRole('button', { name: 'Cancelar tarea', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar tarea', exact: true }).click();
    await expect(ficha.getByText('Cancelada', { exact: true }).first()).toBeVisible();
    await expect(ficha.getByRole('button', { name: 'Cancelar tarea', exact: true })).toHaveCount(0);
    expect(phantom('show', task.id, '--json').status).toBe('cancelled');
    await ficha.getByRole('button', { name: 'Cerrar la ficha (Esc)', exact: true }).click();
    await expect(ficha).toHaveCount(0);

    /* ---------- El código cambia: la memoria y el documento que lo citan piden revisión ---------- */
    await writeFile(path.join(f.project, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
    sheet = await openContext();
    await expect(sheet.getByText('2 memorias · 0 skills · 1 documento por actualizar', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /^Revisar la fuente/ })).toBeVisible();
    await sheet.getByRole('button', { name: /La suma resta en vez de sumar/ }).click();
    await expect(sheet.getByText('Su fuente cambió', { exact: true })).toBeVisible();
    await sheet.getByRole('tab', { name: /Documentos/ }).click();
    await expect(sheet.getByText('docs/suma.md', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Su código cambió', { exact: true })).toBeVisible();
    await expect(sheet.getByText('1 fuente con cambios sin commit.', { exact: true })).toBeVisible();

    /* ---------- Corregir y retirar memoria desde la hoja: revisión esperada, motivo y confirmación ---------- */
    await sheet.getByRole('tab', { name: /Memoria/ }).click();
    await sheet.getByRole('button', { name: /La suma resta en vez de sumar/ }).click();
    await sheet.getByRole('button', { name: 'Corregir…', exact: true }).click();
    const correction = sheet.getByRole('form', { name: 'Corregir «La suma resta en vez de sumar»' });
    await correction.getByRole('textbox', { name: 'Título' }).fill('La suma ya suma');
    await correction.getByRole('textbox', { name: 'Texto' }).fill('sum.mjs devuelve a + b.');
    // Sin motivo no se puede guardar.
    await expect(correction.getByRole('button', { name: 'Guardar corrección', exact: true })).toBeDisabled();
    await correction.getByRole('textbox', { name: 'Motivo de la corrección' }).fill('La tarea corrigió la suma');
    await correction.getByRole('button', { name: 'Guardar corrección', exact: true }).click();
    await expect(correction.getByText('¿Guardar la corrección como revisión 2?', { exact: true })).toBeVisible();
    await correction.getByRole('button', { name: 'Sí, guardar', exact: true }).click();
    // La hoja se vuelve a leer: la memoria corregida es vigente otra vez y su historial trae el motivo.
    sheet = page.getByRole('dialog', { name: 'Contexto', exact: true });
    await expect(sheet.getByRole('button', { name: /La suma ya suma/ })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /^Revisar la fuente/ })).toHaveCount(0);
    const memories = () => { const listed = phantom('memory-list', '--workspace', f.project); return Array.isArray(listed) ? listed : listed.memories ?? listed.items; };
    expect(memories().find(memory => memory.key === 'bug.suma.resta')).toMatchObject({ title: 'La suma ya suma', body: 'sum.mjs devuelve a + b.', revision: 2, state: 'active' });
    await sheet.getByRole('button', { name: /La suma ya suma/ }).click();
    await expect(sheet.getByText('La tarea corrigió la suma', { exact: false })).toBeVisible();

    // Conflicto: otra terminal retira la regla mientras la hoja la enseña en su revisión 1. No se escribe y se dice.
    const rule = memories().find(memory => memory.key === 'regla.checks');
    await sheet.getByRole('button', { name: /Las sumas se comprueban con check\.mjs/ }).click();
    await sheet.getByRole('button', { name: 'Retirar…', exact: true }).last().click();
    const retiring = sheet.getByRole('form', { name: 'Retirar «Las sumas se comprueban con check.mjs»' });
    await retiring.getByRole('textbox', { name: 'Motivo para retirarla' }).fill('Ya no hace falta');
    const note2 = path.join(f.home, 'regla.json');
    await writeFile(note2, JSON.stringify({ key: 'regla.checks', kind: 'rule', title: 'Las sumas se comprueban con check.mjs y a mano', body: rule.body, space: 'project' }));
    phantom('memory-edit', rule.id, '--from', note2, '--workspace', f.project, '--revision', '1', '--reason', 'Otra terminal');
    await retiring.getByRole('button', { name: 'Retirar', exact: true }).click();
    await retiring.getByRole('button', { name: 'Sí, retirar', exact: true }).click();
    sheet = page.getByRole('dialog', { name: 'Contexto', exact: true });
    await expect(sheet.getByText('La memoria cambió mientras la veías', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /Las sumas se comprueban con check\.mjs y a mano/ })).toBeVisible();
    expect(memories().find(memory => memory.key === 'regla.checks')).toMatchObject({ revision: 2, state: 'active' });
    // Con la lista recargada, retirar sobre la revisión nueva sí pasa.
    await sheet.getByRole('button', { name: /Las sumas se comprueban con check\.mjs y a mano/ }).click();
    await sheet.getByRole('button', { name: 'Retirar…', exact: true }).last().click();
    const again = sheet.getByRole('form', { name: /^Retirar «Las sumas/ });
    await again.getByRole('textbox', { name: 'Motivo para retirarla' }).fill('Ya no hace falta');
    await again.getByRole('button', { name: 'Retirar', exact: true }).click();
    await again.getByRole('button', { name: 'Sí, retirar', exact: true }).click();
    await expect.poll(() => memories().find(memory => memory.key === 'regla.checks')?.state).toBe('retired');
    await expect(page.getByRole('dialog', { name: 'Contexto', exact: true }).getByText('La memoria cambió mientras la veías')).toHaveCount(0);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
    const process_ = app.process();
    await app.close(); app = undefined;
    await expect.poll(() => process_.exitCode).toBe(0);
  } finally {
    if (hung) { try { process.kill(hung, 'SIGKILL'); } catch { /* La recuperación ya lo terminó. */ } }
    await app?.close(); await f.close();
  }
});
