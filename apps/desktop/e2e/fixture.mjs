import { mkdtemp, mkdir, writeFile, chmod, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../../../', import.meta.url));

export async function fixture() {
  if (!process.env.PHANTOM_E2E_HOST_ROOT) throw new Error('Falta PHANTOM_E2E_HOST_ROOT: usa el checkout real del host, no un mock del socket');
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-electron-'));
  let child;
  try {
    const user = path.join(home, 'user'), data = path.join(home, 'harness'), host = path.join(home, 'host'), bin = path.join(home, 'bin');
    const project = path.join(home, 'proyecto-e2e'), initial = path.join(home, 'inicio-e2e'), profile = path.join(home, 'electron');
    for (const directory of [user, data, host, bin, project, initial, profile]) await mkdir(directory);
    const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
    for (const directory of [project, initial]) {
      git(directory, 'init', '-q', '-b', 'main');
      await writeFile(path.join(directory, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
      await writeFile(path.join(directory, 'check.mjs'), "import assert from 'node:assert/strict'; import { sum } from './sum.mjs'; assert.equal(sum(2,3),5);\n");
      git(directory, 'add', '.'); git(directory, '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', 'commit', '-qm', 'base');
    }
    const cli = path.join(repo, 'packages/harness/bin/phantom.mjs'), contract = path.join(home, 'contract.json'), taskId = path.join(home, 'task-id');
    await writeFile(contract, JSON.stringify({ goal: 'Corregir la suma del proyecto aislado', lane: 'direct', workspace: project, model: 'claude-code/sonnet', scope: ['sum.mjs'], checks: [{ name: 'Suma correcta', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }], budget: { timeoutMs: 30000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } }));
    const provider = path.join(bin, 'claude');
    const config = { cli, data, contract, taskId, fake: path.join(repo, 'packages/harness/test/fake-claude.mjs') };
    await writeFile(provider, `#!${process.execPath}\nimport { runProvider } from ${JSON.stringify(new URL('./provider.mjs', import.meta.url).href)}; await runProvider(${JSON.stringify(config)});\n`); await chmod(provider, 0o700);
    // Lista explícita: el fixture no hereda claves de proveedores, perfiles ni el servicio compartido del usuario.
    const env = {
      PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: user, USER: 'phantom-e2e', LANG: 'C.UTF-8',
      XDG_CONFIG_HOME: path.join(user, 'config'), XDG_STATE_HOME: path.join(user, 'state'), XDG_CACHE_HOME: path.join(user, 'cache'),
      PHANTOM_HOME: data, PHANTOM_WORKSPACE_HOME: host, PHANTOM_HOST_SOCKET: path.join(host, 'host.sock'), PHANTOM_WORKSPACE: initial,
      // Sin bandeja ni notificaciones del sistema: la E2E no toca el escritorio de quien la corre (shell.spec lo cambia a `test`).
      PHANTOM_DESKTOP_SHELL: 'off',
      PHANTOM_DESKTOP_DATA: profile, PHANTOM_CLI: cli, PHANTOM_E2E_CLAUDE: provider, PHANTOM_E2E_HOST_ROOT: process.env.PHANTOM_E2E_HOST_ROOT,
      ...(process.env.DISPLAY ? { DISPLAY: process.env.DISPLAY } : {}), ...(process.env.WAYLAND_DISPLAY ? { WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY } : {}),
    };
    child = fork(fileURLToPath(new URL('./fixture-service.mjs', import.meta.url)), [], { env, execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    let output = '';
    child.stderr.on('data', chunk => { output = (output + chunk).slice(-6000); });
    child.stdout.on('data', chunk => { output = (output + chunk).slice(-6000); });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Fixture sin iniciar: ${output}`)), 20000);
      child.on('message', message => { if (message.type === 'ready') { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Fixture terminó (${code}): ${output}`)); });
    });
    const request = type => new Promise((resolve, reject) => {
      const id = randomUUID(), timer = setTimeout(() => { child.off('message', received); reject(new Error(`Timeout ${type}: ${output}`)); }, 15000);
      const received = message => { if (message.id === id) { clearTimeout(timer); child.off('message', received); message.error ? reject(new Error(message.error)) : resolve(); } };
      child.on('message', received); child.send({ id, type, workspace: project });
    });
    const exited = new Promise(resolve => child.once('exit', resolve));
    return { home, env, project, initial, profile, taskId, readTaskId: async () => (await readFile(taskId, 'utf8')).trim(),
      restartHost: () => request('restart-host'), restartHarness: () => request('restart-harness'),
      async close() {
        try { if (child.exitCode === null && child.connected) { await request('close'); const code = await exited; if (code !== 0) throw new Error(`El fixture no cerró limpio: ${code}`); } }
        finally { if (child.exitCode === null) { child.kill('SIGKILL'); await exited; } await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } // reintenta: un proceso que aún se apaga puede escribir en su caché
      },
    };
  } catch (error) { child?.kill('SIGKILL'); await rm(home, { recursive: true, force: true }); throw error; }
}
