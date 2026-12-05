// Hook de memoria de Claude Code hacia el servidor MCP compartido (`/hooks/memory`): inyecta las normas del repo en
// el primer prompt de cada sesión, sin lanzar procesos. Va en UserPromptSubmit porque Claude Code 2.1.337 no admite
// hooks http en SessionStart. Se edita solo la entrada propia de ~/.claude/settings.json,
// reconocida por su URL; el resto del archivo queda byte a byte (jsonc-parser).
import { readFile, writeFile, rename, rm, mkdir, copyFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { parse as parseJson, parseTree, findNodeAtLocation, modify, applyEdits } from 'jsonc-parser';
import { httpToken, DEFAULT_HTTP_PORT } from './toolkit-http.mjs';

const ROUTE = '/hooks/memory', EVENT = 'UserPromptSubmit';
const ROUTES = new Set([ROUTE, '/hooks/session-start']);
// Edición por índice: insertar o borrar solo la entrada propia, sin reescribir sus vecinas.
const edit = (text, keys, value, extra = {}) => {
  const source = text?.trim() ? text : '{}\n';
  return applyEdits(source, modify(source, keys, value, { ...extra, formattingOptions: { insertSpaces: !/^\t/m.test(source), tabSize: 2, eol: source.includes('\r\n') ? '\r\n' : '\n' } }));
};
const ours = group => (group?.hooks ?? []).some(hook => hook?.type === 'http' && typeof hook.url === 'string' && ROUTES.has(new URL(hook.url, 'http://x').pathname));

export function memoryHookGroup({ port = DEFAULT_HTTP_PORT, token }) {
  return { hooks: [{ type: 'http', url: `http://127.0.0.1:${port}${ROUTE}?client=claude`, headers: { Authorization: `Bearer ${token}` }, timeout: 5 }] };
}

export async function claudeHooks(action, { data, port = DEFAULT_HTTP_PORT, home = homedir(), env = process.env, dryRun = false } = {}) {
  if (!['install', 'uninstall', 'status'].includes(action)) throw new Error('claude-hooks: install, uninstall o status');
  if (!data || !path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
  const base = env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(home, '.claude');
  const file = path.join(base, 'settings.json');
  let before = null; try { before = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const parsed = before === null ? {} : parseJson(before, [], { allowTrailingComma: true });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${file} no es un objeto JSON`);
  const groups = Array.isArray(parsed.hooks?.[EVENT]) ? parsed.hooks[EVENT] : [];
  const installed = groups.some(ours);
  if (action === 'status') return { file, installed };
  let next = before ?? '{}\n';
  const arrayNode = text => findNodeAtLocation(parseTree(text), ['hooks', EVENT]);
  // Quita las entradas propias por rango de texto, de atrás hacia adelante; sus vecinas no se tocan.
  const removeOurs = text => {
    for (let i = groups.length - 1; i >= 0; i--) {
      if (!ours(groups[i])) continue;
      const items = arrayNode(text).children, item = items[i], end = item.offset + item.length;
      if (i > 0) { const prev = items[i - 1]; text = text.slice(0, prev.offset + prev.length) + text.slice(end); }
      else if (items[1]) text = text.slice(0, item.offset) + text.slice(items[1].offset);
      else text = edit(text, ['hooks', EVENT], []);
    }
    return text;
  };
  // Añade la entrada propia en una línea tras el último elemento, con la sangría de ese elemento.
  const append = (text, group) => {
    const node = arrayNode(text), last = node?.children?.at(-1);
    if (!last) return edit(text, ['hooks', EVENT], [group]);
    const lineStart = text.lastIndexOf('\n', last.offset) + 1, indent = text.slice(lineStart, last.offset).match(/^\s*/)[0];
    const at = last.offset + last.length, eol = text.includes('\r\n') ? '\r\n' : '\n';
    const sameLine = !text.slice(node.offset, at).includes('\n');
    return text.slice(0, at) + (sameLine ? ', ' : `,${eol}${indent}`) + JSON.stringify(group) + text.slice(at);
  };
  if (action === 'uninstall') {
    if (!installed) return { file, changed: false };
    next = removeOurs(next);
    if (groups.every(ours)) next = edit(next, ['hooks', EVENT], undefined);
  } else {
    const token = await httpToken(data, { create: !dryRun }) ?? '<token>', group = memoryHookGroup({ port, token });
    const current = groups.filter(ours);
    if (current.length === 1 && JSON.stringify(current[0]) === JSON.stringify(group)) return { file, changed: false };
    next = removeOurs(next);
    const left = groups.length - current.length;
    next = left ? append(next, group) : edit(next, ['hooks', EVENT], [group]);
  }
  if (dryRun) return { file, changed: true, dryRun: true };
  await mkdir(base, { recursive: true });
  let backup = null;
  if (before !== null) { backup = `${file}.phantom-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`; await copyFile(file, backup); }
  const mode = before === null ? 0o600 : (await stat(file)).mode & 0o777, temp = `${file}.phantom-${randomUUID()}.tmp`;
  try {
    await writeFile(temp, next, { mode, flag: 'wx' });
    if (before !== null && await readFile(file, 'utf8') !== before) throw new Error(`${file} cambió durante la edición; no se escribe`);
    await rename(temp, file);
  } finally { await rm(temp, { force: true }); }
  return { file, changed: true, backup };
}
