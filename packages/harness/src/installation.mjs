import { readFile, writeFile, mkdir, realpath, lstat, stat, rename, rm, open } from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { parse as parseJson, parseTree, modify, applyEdits } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { packageRoot, cliFile, packageInfo } from './package-info.mjs';
import { httpToken, httpEndpoint, DEFAULT_HTTP_PORT } from './toolkit-http.mjs';
import { nodeBinary } from './node-binary.mjs';

export const installTargets = ['claude', 'codex', 'opencode'];
const begin = '# >>> phantom-harness:mcp';
const end = '# <<< phantom-harness:mcp';
const sha = value => createHash('sha256').update(value).digest('hex');
const canonical = value => value && typeof value === 'object'
  ? Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  : JSON.stringify(value);
const equal = (a, b) => canonical(a) === canonical(b);
const own = (object, key) => Object.hasOwn(object ?? {}, key);
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const conflict = (file, message) => { throw new Error(`install_conflict: ${file}: ${message}`); };
const within = (root, target) => { const r = path.relative(root, target); return r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

async function optional(file) {
  try { return await readFile(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function physical(file) {
  const parts = []; let current = path.resolve(file);
  for (;;) {
    try { return path.join(await realpath(current), ...parts.reverse()); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(current); if (parent === current) throw error;
      // Un enlace roto no se sustituye por un archivo distinto.
      try { if ((await lstat(current)).isSymbolicLink()) conflict(current, 'enlace simbólico roto'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      parts.push(path.basename(current)); current = parent;
    }
  }
}
function parseConfig(text, format, file) {
  if (format === 'toml') {
    try { return parseToml(text ?? ''); } catch { throw new Error(`install_config: TOML inválido en ${file}`); }
  }
  if (text === null || !text.trim()) return {};
  const errors = [], options = { allowTrailingComma: format === 'jsonc', disallowComments: format === 'json' };
  const result = parseJson(text, errors, options);
  if (errors.length || !plain(result)) throw new Error(`install_config: JSON${format === 'jsonc' ? 'C' : ''} inválido en ${file}`);
  const tree = parseTree(text, [], options);
  const visit = node => {
    if (node.type === 'object') {
      const names = node.children.map(p => p.children[0].value);
      if (new Set(names).size !== names.length) throw new Error(`install_config: claves duplicadas en ${file}`);
    }
    for (const child of node.children ?? []) visit(child);
  };
  if (tree) visit(tree);
  return result;
}
function valueAt(config, layout) {
  const container = config[layout.container];
  if (container !== undefined && !plain(container)) conflict(layout.config, `${layout.container} debe ser una tabla/objeto`);
  return container?.phantom;
}
export function jsonEdit(text, keys, value) {
  const source = text?.trim() ? text : '{}\n';
  return applyEdits(source, modify(source, keys, value, { formattingOptions: { insertSpaces: !/^\t/m.test(source), tabSize: 2, eol: source.includes('\r\n') ? '\r\n' : '\n' } }));
}
function tomlBlock(value, eol = '\n') {
  return [begin, '[mcp_servers.phantom]', `command = ${JSON.stringify(value.command)}`, `args = ${JSON.stringify(value.args)}`,
    'enabled = true', 'startup_timeout_sec = 20', 'tool_timeout_sec = 60', end, ''].join(eol);
}
function blockRange(text, file) {
  const first = text.indexOf(begin), last = text.indexOf(end);
  if (first < 0 && last < 0) return null;
  if (first < 0 || last < first || text.indexOf(begin, first + 1) >= 0 || text.indexOf(end, last + 1) >= 0
    || first > 0 && text[first - 1] !== '\n') conflict(file, 'marcadores TOML ambiguos');
  let finish = last + end.length;
  if (text.slice(finish, finish + 2) === '\r\n') finish += 2; else if (text[finish] === '\n') finish++;
  const body = text.slice(first, finish);
  const parsed = parseConfig(body, 'toml', file);
  if (!plain(parsed.mcp_servers?.phantom) || Object.keys(parsed).some(k => k !== 'mcp_servers') || Object.keys(parsed.mcp_servers).length !== 1) conflict(file, 'bloque TOML contiene datos ajenos');
  return { first, finish, body };
}

export function clientLayout(target, { scope, root, home, env }) {
  if (!installTargets.includes(target)) throw new Error(`Cliente desconocido: ${target}`);
  const expand = value => path.resolve(value.startsWith('~/') ? path.join(home, value.slice(2)) : value);
  if (target === 'claude') {
    const base = scope === 'project' ? path.join(root, '.claude') : env.CLAUDE_CONFIG_DIR ? expand(env.CLAUDE_CONFIG_DIR) : path.join(home, '.claude');
    return { target, format: 'json', container: 'mcpServers', skillDir: path.join(base, 'skills/phantom'),
      candidates: [scope === 'project' ? path.join(root, '.mcp.json') : env.CLAUDE_CONFIG_DIR ? path.join(base, '.claude.json') : path.join(home, '.claude.json')] };
  }
  if (target === 'codex') {
    const base = scope === 'project' ? path.join(root, '.codex') : env.CODEX_HOME ? expand(env.CODEX_HOME) : path.join(home, '.codex');
    return { target, format: 'toml', container: 'mcp_servers', skillDir: path.join(scope === 'project' ? root : home, '.agents/skills/phantom'), candidates: [path.join(base, 'config.toml')] };
  }
  const base = scope === 'project' ? root : path.join(env.XDG_CONFIG_HOME ? expand(env.XDG_CONFIG_HOME) : path.join(home, '.config'), 'opencode');
  return { target, format: 'jsonc', container: 'mcp', skillDir: path.join(scope === 'project' ? path.join(root, '.opencode') : base, 'skills/phantom'),
    candidates: [path.join(base, 'opencode.jsonc'), path.join(base, 'opencode.json')] };
}
// transport http: el cliente se conecta al servidor compartido (`phantom mcp --http`) en lugar de lanzar su propio
// proceso stdio. Solo en ámbito user: el token iría en la configuración y la del proyecto suele versionarse.
function registration(target, { data, scope, root, transport, url, token }) {
  if (transport === 'http') {
    // ?client= le dice al servidor compartido qué cliente es cada sesión (afecta a tasks.runtime).
    const headers = { Authorization: `Bearer ${token}` }, endpoint = new URL(url);
    endpoint.searchParams.set('client', target);
    return target === 'opencode' ? { type: 'remote', url: endpoint.href, headers, enabled: true } : { type: 'http', url: endpoint.href, headers };
  }
  const args = [cliFile, 'mcp', '--data', data, '--client', target, ...(scope === 'project' ? ['--workspace', root] : [])];
  if (target === 'opencode') return { type: 'local', command: [nodeBinary(), ...args], enabled: true };
  if (target === 'codex') return { command: nodeBinary(), args, enabled: true, startup_timeout_sec: 20, tool_timeout_sec: 60 };
  return { type: 'stdio', command: nodeBinary(), args };
}

async function settings(options) {
  const { target = 'all', scope = 'project', workspace = process.cwd(), data, env = process.env, transport = 'stdio', port = DEFAULT_HTTP_PORT } = options;
  if (!['user', 'project'].includes(scope)) throw new Error('Ámbito de instalación: user o project');
  if (!data || !path.isAbsolute(data)) throw new Error('El estado de instalación requiere una ruta absoluta');
  const home = await realpath(options.home ?? homedir()), root = scope === 'project' ? await realpath(workspace) : home;
  if (!(await stat(root)).isDirectory()) throw new Error('La raíz de instalación debe ser un directorio');
  const targets = target === 'all' ? installTargets : target.split(',').map(s => s.trim());
  if (!targets.length || targets.some(t => !installTargets.includes(t))) throw new Error('target: claude, codex, opencode o all');
  if (!['stdio', 'http'].includes(transport)) throw new Error('transport: stdio o http');
  if (transport === 'stdio') return { targets: [...new Set(targets)], scope, root, home, data, env, transport };
  if (scope !== 'user') throw new Error('transport http solo con --user: el token no debe quedar en la configuración del proyecto');
  if (target === 'all' ? false : targets.includes('codex')) throw new Error('transport http aún no está soportado para codex; usa stdio');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port debe ser un entero entre 1 y 65535');
  // Con all, codex sigue en stdio: el servidor compartido solo se registra donde el cliente lo admite.
  const token = await httpToken(data, { create: !options.dryRun }) ?? '<token>';
  return { targets: [...new Set(targets)], scope, root, home, data, env, transport, port, token, url: httpEndpoint({ port }) };
}
async function ledgerAt(data) {
  const file = path.join(data, 'installations.json'), text = await optional(file);
  if (text === null) return { file, text, value: { schema: 1, installations: {} } };
  let value; try { value = JSON.parse(text); } catch { throw new Error('Registro de instalación inválido'); }
  if (value.schema !== 1 || !plain(value.installations)) throw new Error('Versión de registro de instalación no soportada');
  for (const record of Object.values(value.installations)) {
    if (!plain(record) || !installTargets.includes(record.target) || !['user', 'project'].includes(record.scope)
      || typeof record.root !== 'string' || !plain(record.config) || !Array.isArray(record.files)
      || typeof record.config.file !== 'string' || typeof record.config.target !== 'string'
      || record.files.some(f => !plain(f) || typeof f.file !== 'string' || typeof f.target !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256 ?? ''))) throw new Error('Registro de instalación inconsistente');
  }
  return { file, text, value };
}
async function layoutsFor(config, ledger) {
  const result = [];
  for (const target of config.targets) {
    const layout = clientLayout(target, config);
    const id = sha(JSON.stringify({ target, scope: config.scope, root: config.root, candidates: layout.candidates, skillDir: layout.skillDir }));
    const previous = ledger.installations[id];
    if (previous && (previous.target !== target || previous.scope !== config.scope || previous.root !== config.root
      || !layout.candidates.includes(previous.config?.file) || previous.files?.some(f => !['SKILL.md', 'references/usage.md'].some(name => f.file === path.join(layout.skillDir, name))))) throw new Error('Registro de instalación inconsistente');
    let selected = previous?.config.file;
    if (!selected) {
      for (const candidate of layout.candidates) if (await optional(candidate) !== null) { selected = candidate; break; }
      selected ??= layout.candidates.at(-1);
    }
    layout.config = selected;
    // Dos archivos OpenCode pueden contribuir configuración. Evita ocultar una
    // definición distinta detrás de su precedencia.
    for (const candidate of layout.candidates.filter(p => p !== selected)) {
      const text = await optional(candidate);
      if (text !== null && valueAt(parseConfig(text, layout.format, candidate), { ...layout, config: candidate }) !== undefined) conflict(candidate, 'Phantom ya está definido en otra fuente de configuración');
    }
    result.push({ ...layout, id, previous });
  }
  return result;
}

class FilePlan {
  constructor(config) { this.config = config; this.files = new Map(); }
  async get(file) {
    const target = await physical(file);
    if (this.config.scope === 'project' && file !== path.join(this.config.data, 'installations.json') && !within(this.config.root, target)) conflict(file, 'el destino sale del proyecto mediante un enlace');
    let item = this.files.get(target);
    if (!item) {
      const before = await optional(target);
      const mode = before === null ? 0o600 : (await stat(target)).mode & 0o777;
      item = { file, target, before, after: before, mode }; this.files.set(target, item);
    }
    return item;
  }
  changes() { return [...this.files.values()].filter(f => f.before !== f.after); }
  async apply() {
    const written = [];
    try {
      for (const item of this.changes()) {
        if (await optional(item.target) !== item.before) conflict(item.file, 'cambió durante la instalación');
        if (item.after === null) await rm(item.target);
        else {
          await mkdir(path.dirname(item.target), { recursive: true });
          const temp = `${item.target}.phantom-${randomUUID()}.tmp`;
          try {
            await writeFile(temp, item.after, { mode: item.mode, flag: 'wx' });
            if (await optional(item.target) !== item.before) conflict(item.file, 'cambió antes de guardar');
            await rename(temp, item.target);
          } finally { await rm(temp, { force: true }); }
        }
        written.push(item);
      }
    } catch (error) {
      const conflicts = [];
      for (const item of written.reverse()) {
        if (await optional(item.target) !== item.after) { conflicts.push(item.file); continue; }
        if (item.before === null) await rm(item.target, { force: true });
        else await writeFile(item.target, item.before, { mode: item.mode });
      }
      if (conflicts.length) error.message += `; rollback conservó cambios concurrentes en ${conflicts.join(', ')}`;
      throw error;
    }
  }
}

function sameConfigOwner(record, item, layout) { return record.config?.owned && record.config.target === item.target && record.config.container === layout.container; }
function checkPreviousTarget(part, item) { if (part && part.target !== item.target) conflict(item.file, 'el destino del enlace cambió desde la instalación'); }

async function planInstall(config, ledger, plan) {
  const layouts = await layoutsFor(config, ledger.value), selected = new Set(layouts.map(l => l.id));
  const next = structuredClone(ledger.value), info = await packageInfo();
  const all = Object.entries(ledger.value.installations);
  const sourceFiles = ['SKILL.md', 'references/usage.md'];
  for (const layout of layouts) {
    const previous = layout.previous, desired = registration(layout.target, layout.target === 'codex' ? { ...config, transport: 'stdio' } : config), item = await plan.get(layout.config);
    checkPreviousTarget(previous?.config, item);
    const parsed = parseConfig(item.before, layout.format, layout.config), current = valueAt(parsed, layout);
    const otherOwners = all.filter(([id, record]) => id !== layout.id && sameConfigOwner(record, item, layout));
    const shared = otherOwners.find(([, r]) => equal(r.config.installed, current));
    let owned = previous?.config.owned ?? Boolean(shared);
    if (current !== undefined) {
      if (owned && !equal(current, previous?.config.installed ?? shared[1].config.installed)) conflict(item.file, 'la entrada Phantom fue modificada');
      if (!owned && !equal(current, desired)) conflict(item.file, 'existe una entrada phantom ajena a este instalador');
      if (!equal(current, desired) && otherOwners.some(([id]) => !selected.has(id))) conflict(item.file, 'la entrada está compartida con otra instalación');
    } else owned = true;
    let blockSha = previous?.config.blockSha ?? shared?.[1].config.blockSha ?? null;
    if (owned) {
      if (layout.format === 'toml') {
        const oldRange = blockRange(item.before ?? '', item.file);
        if (oldRange && current === undefined) conflict(item.file, 'hay marcadores ajenos o una entrada TOML incompleta');
        if (current !== undefined && (!oldRange || blockSha && sha(oldRange.body) !== blockSha)) conflict(item.file, 'el bloque TOML propio fue modificado o perdió sus marcadores');
        const source = item.after ?? '', range = blockRange(source, item.file), block = tomlBlock(desired, source.includes('\r\n') ? '\r\n' : '\n');
        item.after = range ? source.slice(0, range.first) + block + source.slice(range.finish) : source + (source ? (source.endsWith('\n') ? '\n' : '\n\n') : '') + block;
        try { parseConfig(item.after, 'toml', item.file); }
        catch { throw new Error(`install_shape: ${item.file}: esa forma TOML no permite añadir una tabla MCP; usa tablas [mcp_servers.NOMBRE]`); }
        blockSha = sha(block);
      } else item.after = jsonEdit(item.after, [layout.container, 'phantom'], desired);
    }
    const schemaAdded = previous?.config.schemaAdded ?? (layout.target === 'opencode' && !own(parsed, '$schema'));
    if (layout.target === 'opencode' && !own(parsed, '$schema')) item.after = jsonEdit(item.after, ['$schema'], 'https://opencode.ai/config.json');
    const record = { target: layout.target, scope: config.scope, root: config.root, version: info.version,
      config: { file: layout.config, target: item.target, format: layout.format, container: layout.container, installed: desired, owned, schemaAdded,
        containerCreated: previous?.config.containerCreated ?? !own(parsed, layout.container), blockSha,
        wholeOwnedHash: item.before === null || previous?.config.wholeOwnedHash && sha(item.before) === previous.config.wholeOwnedHash ? 'pending' : null }, files: [] };
    for (const name of sourceFiles) {
      const destination = path.join(layout.skillDir, name), dest = await plan.get(destination);
      const text = await readFile(path.join(packageRoot, 'toolkit/phantom', name), 'utf8'), digest = sha(text);
      const old = previous?.files.find(f => f.file === destination); checkPreviousTarget(old, dest);
      const otherFiles = all.filter(([id]) => id !== layout.id).flatMap(([id, r]) => r.files.filter(f => f.target === dest.target && f.owned).map(f => ({ id, ...f })));
      const inherited = otherFiles.find(f => dest.before !== null && f.sha256 === sha(dest.before));
      const ownFile = old?.owned ?? Boolean(inherited);
      if (dest.before !== null) {
        if (ownFile && sha(dest.before) !== (old?.sha256 ?? inherited.sha256)) conflict(dest.file, 'el archivo propio fue editado');
        if (!ownFile && sha(dest.before) !== digest) conflict(dest.file, 'archivo ajeno existente');
        if (sha(dest.before) !== digest && otherFiles.some(f => !selected.has(f.id))) conflict(dest.file, 'archivo compartido con otra instalación');
      }
      const ownedFile = dest.before === null || ownFile;
      if (ownedFile) dest.after = text;
      record.files.push({ file: destination, target: dest.target, sha256: digest, owned: ownedFile });
    }
    next.installations[layout.id] = record;
  }
  for (const layout of layouts) {
    const record = next.installations[layout.id];
    if (record.config.wholeOwnedHash === 'pending') record.config.wholeOwnedHash = sha(plan.files.get(record.config.target).after);
  }
  return { next, layouts };
}

async function planUninstall(config, ledger, plan) {
  const layouts = await layoutsFor(config, ledger.value), next = structuredClone(ledger.value);
  for (const layout of layouts) delete next.installations[layout.id];
  const remaining = Object.values(next.installations);
  for (const layout of layouts) {
    const record = layout.previous; if (!record) continue;
    const item = await plan.get(record.config.file); checkPreviousTarget(record.config, item);
    const current = valueAt(parseConfig(item.before, layout.format, item.file), layout);
    const shared = remaining.some(r => sameConfigOwner(r, item, layout));
    if (record.config.owned && current !== undefined && !shared) {
      if (!equal(current, record.config.installed)) conflict(item.file, 'la entrada Phantom fue modificada; se conserva');
      const anyOtherOwner = remaining.some(r => r.config?.target === item.target || r.files.some(f => f.target === item.target && f.owned));
      if (record.config.wholeOwnedHash && sha(item.before) === record.config.wholeOwnedHash && !anyOtherOwner) item.after = null;
      else if (layout.format === 'toml') {
        const range = blockRange(item.after ?? '', item.file);
        if (!range || sha(range.body) !== record.config.blockSha) conflict(item.file, 'bloque TOML modificado');
        item.after = item.after.slice(0, range.first) + item.after.slice(range.finish);
        parseConfig(item.after, 'toml', item.file);
      } else {
        item.after = jsonEdit(item.after, [layout.container, 'phantom'], undefined);
        const parsed = parseConfig(item.after, layout.format, item.file);
        if (record.config.containerCreated && plain(parsed[layout.container]) && !Object.keys(parsed[layout.container]).length) item.after = jsonEdit(item.after, [layout.container], undefined);
      }
    }
    if (item.after !== null && record.config.schemaAdded && !remaining.some(r => r.config?.target === item.target && r.target === 'opencode')) {
      const parsed = parseConfig(item.after, layout.format, item.file);
      if (parsed.$schema === 'https://opencode.ai/config.json') item.after = jsonEdit(item.after, ['$schema'], undefined);
    }
    for (const file of record.files) {
      if (!file.owned || remaining.some(r => r.files.some(f => f.target === file.target && f.owned))) continue;
      const item = await plan.get(file.file); checkPreviousTarget(file, item);
      if (item.before !== null && sha(item.before) !== file.sha256) conflict(item.file, 'skill editada; se conserva');
      item.after = null;
    }
  }
  return { next, layouts };
}

async function mutate(operation, options) {
  const config = await settings(options), lockFile = path.join(config.data, 'installations.lock');
  let lock;
  try {
    if (!options.dryRun) {
      await mkdir(config.data, { recursive: true, mode: 0o700 });
      try { lock = await open(lockFile, 'wx', 0o600); await lock.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() })); }
      catch (error) { if (error.code === 'EEXIST') throw new Error(`install_locked: hay una instalación sin resolver; revisa ${lockFile}`); throw error; }
    }
    const ledger = await ledgerAt(config.data), plan = new FilePlan(config);
    const { next, layouts } = await (operation === 'install' ? planInstall : planUninstall)(config, ledger, plan);
    if (!equal(next, ledger.value)) {
      if (plan.files.has(await physical(ledger.file))) conflict(ledger.file, 'el registro comparte destino con un archivo del cliente');
      const record = await plan.get(ledger.file); record.after = JSON.stringify(next, null, 2) + '\n';
    }
    const actions = plan.changes().map(f => ({ path: f.file, action: f.after === null ? 'remove' : f.before === null ? 'create' : 'update' }));
    if (!options.dryRun) await plan.apply();
    return { operation, scope: config.scope, root: config.root, targets: layouts.map(l => l.target), dryRun: options.dryRun ?? false,
      changed: actions.length, actions, ledger: ledger.file, restartClients: options.dryRun ? [] : layouts.map(l => l.target) };
  } finally { if (lock) { await lock.close(); await rm(lockFile, { force: true }); } }
}
export const installToolkit = options => mutate('install', options);
export const uninstallToolkit = options => mutate('uninstall', options);

export async function installationStatus(options) {
  const config = await settings(options), ledger = await ledgerAt(config.data), rows = [];
  for (const layout of await layoutsFor(config, ledger.value)) {
    const record = layout.previous;
    if (!record) { rows.push({ target: layout.target, installed: false, config: layout.config }); continue; }
    const text = await optional(layout.config), value = valueAt(parseConfig(text, layout.format, layout.config), layout);
    const files = [];
    for (const file of record.files) {
      const text = await optional(file.file);
      files.push({ path: file.file, owned: file.owned, matches: text !== null && sha(text) === file.sha256 && await physical(file.file) === file.target });
    }
    const configMatches = equal(value, record.config.installed) && await physical(layout.config) === record.config.target;
    const installed = record.config.installed, remote = typeof installed.url === 'string';
    let runtimePresent = true, server;
    if (remote) {
      // Sin token, un servidor vivo responde 401; cualquier otra cosa (o nada) es que no está.
      try { const res = await fetch(installed.url, { method: 'POST', signal: AbortSignal.timeout(1500) }); runtimePresent = res.status === 401; }
      catch { runtimePresent = false; }
      server = { url: installed.url, reachable: runtimePresent };
    } else {
      const launch = layout.target === 'opencode' ? installed.command : [installed.command, ...(installed.args ?? [])];
      for (const file of launch.slice(0, 2)) {
        try { if (typeof file !== 'string' || !(await stat(file)).isFile()) runtimePresent = false; } catch { runtimePresent = false; }
      }
    }
    rows.push({ target: layout.target, installed: true, version: record.version, config: layout.config, configOwned: record.config.owned,
      transport: remote ? 'http' : 'stdio', ...(server ? { server } : {}),
      configMatches, runtimePresent, files, healthy: configMatches && runtimePresent && files.every(f => f.matches) });
  }
  return { scope: config.scope, root: config.root, data: config.data, clients: rows };
}
