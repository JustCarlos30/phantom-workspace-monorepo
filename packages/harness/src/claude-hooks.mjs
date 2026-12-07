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

// UserPromptSubmit inyecta la memoria en el primer prompt; Stop es la compuerta de consolidación;
// PreToolUse (matcher Bash) es la guardia de git destructivo en el checkout compartido.
const ROUTE = '/hooks/memory', EVENTS = ['UserPromptSubmit', 'Stop', 'PreToolUse'];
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
  const groupsOf = (text, event) => { const value = parseJson(text, [], { allowTrailingComma: true })?.hooks?.[event]; return Array.isArray(value) ? value : []; };
  const installedIn = EVENTS.filter(event => groupsOf(before ?? '{}', event).some(ours));
  if (action === 'status') return { file, installed: installedIn.length === EVENTS.length, events: installedIn };
  const arrayNode = (text, event) => findNodeAtLocation(parseTree(text), ['hooks', event]);
  // Quita las entradas propias por rango de texto, de atrás hacia adelante; sus vecinas no se tocan.
  const removeOurs = (text, event) => {
    const groups = groupsOf(text, event);
    for (let i = groups.length - 1; i >= 0; i--) {
      if (!ours(groups[i])) continue;
      const items = arrayNode(text, event).children, item = items[i], end = item.offset + item.length;
      if (i > 0) { const prev = items[i - 1]; text = text.slice(0, prev.offset + prev.length) + text.slice(end); }
      else if (items[1]) text = text.slice(0, item.offset) + text.slice(items[1].offset);
      else {
        const prop = arrayNode(text, event).parent, props = prop.parent.children, at = props.indexOf(prop);
        if (at > 0) text = text.slice(0, props[at - 1].offset + props[at - 1].length) + text.slice(prop.offset + prop.length);
        else if (props[1]) text = text.slice(0, prop.offset) + text.slice(props[1].offset);
        else text = edit(text, ['hooks', event], undefined);
      }
    }
    return text;
  };
  // Añade la entrada propia en una línea tras el último elemento, con la sangría de ese elemento.
  const append = (text, event, group) => {
    const node = arrayNode(text, event), last = node?.children?.at(-1);
    if (!node) {
      const props = findNodeAtLocation(parseTree(text), ['hooks'])?.children, tail = props?.at(-1);
      if (tail) {
        const start = text.lastIndexOf('\n', tail.offset) + 1, pad = text.slice(start, tail.offset).match(/^\s*/)[0], end = tail.offset + tail.length;
        return text.slice(0, end) + `,${text.includes('\r\n') ? '\r\n' : '\n'}${pad}${JSON.stringify(event)}: ${JSON.stringify([group])}` + text.slice(end);
      }
    }
    if (!last) return edit(text, ['hooks', event], [group]);
    const lineStart = text.lastIndexOf('\n', last.offset) + 1, indent = text.slice(lineStart, last.offset).match(/^\s*/)[0];
    const at = last.offset + last.length, eol = text.includes('\r\n') ? '\r\n' : '\n';
    const sameLine = !text.slice(node.offset, at).includes('\n');
    return text.slice(0, at) + (sameLine ? ', ' : `,${eol}${indent}`) + JSON.stringify(group) + text.slice(at);
  };
  let next = before ?? '{}\n';
  if (action === 'uninstall') {
    if (!installedIn.length) return { file, changed: false };
    for (const event of EVENTS) next = removeOurs(next, event);
  } else {
    const token = await httpToken(data, { create: !dryRun }) ?? '<token>', base = memoryHookGroup({ port, token });
    const groupFor = event => event === 'PreToolUse' ? { matcher: 'Bash', ...base } : base;
    const same = EVENTS.every(event => { const own = groupsOf(next, event).filter(ours); return own.length === 1 && JSON.stringify(own[0]) === JSON.stringify(groupFor(event)); });
    if (same) return { file, changed: false };
    for (const event of EVENTS) next = append(removeOurs(next, event), event, groupFor(event));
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
