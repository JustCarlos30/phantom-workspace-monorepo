// Hooks de Phantom para OpenCode (paridad con claude-hooks.mjs): un plugin de usuario en
// <XDG_CONFIG_HOME|~/.config>/opencode/plugin/phantom-hooks.js que llama al mismo endpoint `/hooks/memory` del servidor
// MCP compartido con ?client=opencode. El archivo es enteramente de Phantom y se reconoce por su marca de cabecera; un
// archivo ajeno con ese nombre nunca se pisa ni se borra.
import { readFile, writeFile, rename, rm, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { httpToken, DEFAULT_HTTP_PORT } from './toolkit-http.mjs';

const TEMPLATE = fileURLToPath(new URL('../integrations/opencode/hooks.mjs', import.meta.url));
const MARK = '// phantom-harness:opencode-hooks';
const PLACEHOLDER = '/* phantom-config */ null';
// Equivalentes de UserPromptSubmit, PreToolUse (Bash) y Stop de Claude Code.
export const OPENCODE_HOOK_EVENTS = Object.freeze(['chat.message', 'tool.execute.before', 'session.idle']);

export function opencodeHooksFile({ home = homedir(), env = process.env } = {}) {
  const base = env.XDG_CONFIG_HOME ? path.resolve(env.XDG_CONFIG_HOME) : path.join(home, '.config');
  return path.join(base, 'opencode/plugin/phantom-hooks.js');
}

export async function opencodePlugin({ port = DEFAULT_HTTP_PORT, token }) {
  const template = await readFile(TEMPLATE, 'utf8');
  if (!template.startsWith(MARK) || !template.includes(PLACEHOLDER)) throw new Error('opencode-hooks: plantilla del plugin inválida');
  return template.replace(PLACEHOLDER, JSON.stringify({ url: `http://127.0.0.1:${port}/hooks/memory?client=opencode`, token }));
}

export async function opencodeHooks(action, { data, port = DEFAULT_HTTP_PORT, home = homedir(), env = process.env, dryRun = false } = {}) {
  if (!['install', 'uninstall', 'status'].includes(action)) throw new Error('opencode-hooks: install, uninstall o status');
  if (!data || !path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port debe ser un entero entre 1 y 65535');
  const file = opencodeHooksFile({ home, env });
  let before = null; try { before = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const ours = before !== null && before.startsWith(MARK);
  if (action === 'status') return { file, installed: ours, events: ours ? [...OPENCODE_HOOK_EVENTS] : [] };
  if (before !== null && !ours) throw new Error(`install_conflict: ${file}: existe un plugin ajeno con ese nombre; no se toca`);
  if (action === 'uninstall') {
    if (!ours) return { file, changed: false };
    if (dryRun) return { file, changed: true, dryRun: true };
    await rm(file);
    return { file, changed: true };
  }
  const token = await httpToken(data, { create: !dryRun }) ?? '<token>';
  const next = await opencodePlugin({ port, token });
  if (before === next) return { file, changed: false };
  if (dryRun) return { file, changed: true, dryRun: true };
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.phantom-${randomUUID()}.tmp`;
  try {
    // El plugin lleva el token del servidor: solo lo lee el usuario.
    await writeFile(temp, next, { mode: 0o600, flag: 'wx' });
    let current = null; try { current = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (current !== before) throw new Error(`${file} cambió durante la instalación; no se escribe`);
    await rename(temp, file);
  } finally { await rm(temp, { force: true }); }
  return { file, changed: true };
}
