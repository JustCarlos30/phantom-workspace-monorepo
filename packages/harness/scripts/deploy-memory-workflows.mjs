#!/usr/bin/env node
import { readFile, writeFile, mkdir, lstat, realpath, mkdtemp, cp, rm, chmod } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const source = fileURLToPath(new URL('../', import.meta.url));
// Mismas raíces que bin/phantom.mjs: PHANTOM_HOME > XDG_STATE_HOME > ~/.local/state. El runtime
// instalado vive bajo el prefijo npm del usuario (PHANTOM_INSTALLED lo sustituye si es otro).
const installed = path.resolve(process.env.PHANTOM_INSTALLED ?? path.join(homedir(), '.local/lib/node_modules/phantom-harness'));
const data = path.resolve(process.env.PHANTOM_HOME ?? path.join(process.env.XDG_STATE_HOME ?? path.join(homedir(), '.local/state'), 'phantom'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const additions = {
  import: "import { memoryMcpTools, memoryToolNames, dispatchMemory } from './memory-mcp.mjs';\n",
  tools: '  ...memoryMcpTools,\n',
  binding: ', ...memoryToolNames',
  args: "    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Argumentos inválidos: se requiere un objeto');\n",
  dispatch: '    if (memoryToolNames.has(name)) return dispatchMemory(this.knowledge, root, name, args, signal);\n',
  routing: 'Antes de preparar una card, resuelve y carga card.prepare; al consolidar hallazgos, resuelve y carga memory.consolidate. Conversar no exige crear cards. memory_add/edit/retire son escrituras del operador en Knowledge; no acreditan autenticación humana ni amplían el mandato. ',
  authority: 'Permite memoria del operador mediante memory_add/edit/retire; no acredita autenticación humana. ',
};
function once(text, needle, replacement) {
  if (text.split(needle).length !== 2) throw new Error(`toolkit_shape: ancla ausente o ambigua: ${needle}`);
  return text.replace(needle, replacement);
}

// Sólo inserciones: el resto de los bytes (incluidas conventions) se conserva.
export function patchToolkit(input) {
  let text = input;
  const present = Object.values(additions).map(value => text.includes(value));
  if (present.some(Boolean)) {
    if (!present.every(Boolean)) throw new Error('toolkit_partial: incorporación parcial de memoria');
    for (const value of Object.values(additions)) text = once(text, value, '');
  }
  if (/memoryMcpTools|memoryToolNames|dispatchMemory|memory-mcp\.mjs|card\.prepare|memory\.consolidate/.test(text)) throw new Error('toolkit_shape: integración desconocida');
  for (const anchor of ["export class Toolkit", "get knowledge()", "async call(name, args, signal)", "signal?.throwIfAborted();", "const root = await this.root(args.workspace);"])
    if (!text.includes(anchor)) throw new Error(`toolkit_shape: falta ${anchor}`);
  let result = once(text, "import { packageInfo, cliFile } from './package-info.mjs';\n", "import { packageInfo, cliFile } from './package-info.mjs';\n" + additions.import);
  result = once(result, 'export const toolkitTools = [\n', 'export const toolkitTools = [\n' + additions.tools);
  const binding = result.match(/return Object\.fromEntries\(\[([^\n]+)\]\.map\(name =>/);
  if (!binding || !binding[1].includes("'skills_resource'")) throw new Error('toolkit_shape: bindings inesperados');
  result = once(result, binding[0], binding[0].replace('].map', additions.binding + '].map'));
  result = once(result, '    signal?.throwIfAborted();\n', '    signal?.throwIfAborted();\n' + additions.args);
  result = once(result, '    const root = await this.root(args.workspace);\n', '    const root = await this.root(args.workspace);\n' + additions.dispatch);
  result = once(result, "export const toolkitInstructions = '", "export const toolkitInstructions = '" + additions.routing);
  result = once(result, "authority: '", "authority: '" + additions.authority);
  if (present.every(Boolean) && result !== input) throw new Error('toolkit_partial: integración no canónica');
  return result;
}

async function optional(file) {
  try { return await readFile(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
// Rechaza symlinks en cualquier componente, también para archivos aún ausentes.
async function safe(file) {
  const absolute = path.resolve(file);
  let current = path.parse(absolute).root;
  for (const part of absolute.slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink() || await realpath(current) !== current) throw new Error(`unsafe_path: ${current}`);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return absolute;
}

async function run(executable, args, { cwd = source, timeout = 25000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', expired = false, force;
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => { expired = true; child.kill('SIGTERM'); force = setTimeout(() => child.kill('SIGKILL'), 1000); }, timeout);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer); clearTimeout(force);
      if (expired || code !== 0) reject(new Error(`${executable} ${args.join(' ')}: ${expired ? 'timeout' : `exit ${code}`}\n${stderr}\n${stdout}`));
      else resolve(stdout);
    });
  });
}
const cli = (root, state, args, options) => run(process.execPath, [path.join(root, 'bin/phantom.mjs'), ...args, '--data', state], options).then(JSON.parse);

async function rpc(root, state, workspace, operation) {
  const child = spawn(process.execPath, [path.join(root, 'bin/phantom.mjs'), 'mcp', '--data', state, '--workspace', workspace], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = createInterface({ input: child.stdout }), pending = new Map();
  let sequence = 0, stderr = '', processError;
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.on('error', error => { processError = error; for (const p of pending.values()) p.reject(error); });
  child.stdin.on('error', error => { processError = error; for (const p of pending.values()) p.reject(new Error(`MCP stdin: ${error.message}\n${stderr}`)); });
  const exited = new Promise(resolve => child.once('close', resolve));
  child.once('close', code => { for (const p of pending.values()) p.reject(new Error(`MCP exit ${code}: ${stderr}`)); });
  lines.on('line', line => {
    try {
      const response = JSON.parse(line), p = pending.get(response.id);
      if (p) { pending.delete(response.id); response.error ? p.reject(new Error(response.error.message)) : p.resolve(response.result); }
    } catch (error) { for (const p of pending.values()) p.reject(error); }
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    if (processError || child.exitCode !== null) return reject(processError ?? new Error(`MCP cerrado: ${stderr}`));
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`MCP timeout: ${method}\n${stderr}`)); }, 10000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const call = async (name, args, error = false) => {
    const result = await request('tools/call', { name, arguments: args });
    if (error) { assert.equal(result.isError, true); return result.content[0].text; }
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return JSON.parse(result.content[0].text);
  };
  try {
    await request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'memory-deploy', version: '1' } });
    return await operation({ request, call });
  } finally {
    child.stdin.end();
    const timer = setTimeout(() => child.kill('SIGTERM'), 1000);
    const force = setTimeout(() => child.kill('SIGKILL'), 2000);
    await exited; clearTimeout(timer); clearTimeout(force); lines.close();
    for (const p of pending.values()) p.reject(new Error('MCP cerrado'));
  }
}

async function smoke(root, state, workspace) {
  let id, tools;
  await rpc(root, state, workspace, async ({ request, call }) => {
    tools = (await request('tools/list')).tools;
    for (const name of ['memory_add', 'memory_query', 'memory_edit', 'memory_retire']) assert.ok(tools.some(t => t.name === name), name);
    const memory = { key: 'deploy-smoke', kind: 'rule', title: 'Smoke aislado', body: 'Sólo fixture temporal' };
    const added = await call('memory_add', { memory }); id = added.id;
    assert.equal((await call('memory_query', { operation: 'get', id })).revision, 1);
    assert.equal((await call('memory_edit', { id, revision: 1, memory: { ...memory, body: 'Corregida' }, reason: 'Smoke' })).revision, 2);
    assert.match(await call('memory_edit', { id, revision: 1, memory, reason: 'CAS' }, true), /memory_conflict/);
    assert.equal((await call('memory_retire', { id, revision: 2, reason: 'Smoke terminado' })).state, 'retired');
    assert.deepEqual((await call('memory_query', { operation: 'history', id })).history.map(h => h.revision), [1, 2, 3]);
  });
  await rpc(root, state, workspace, async ({ call }) => {
    assert.equal((await call('memory_query', { operation: 'get', id })).validity.status, 'retired');
    assert.equal((await call('memory_query', { operation: 'history', id })).total, 3);
  });
  return tools;
}

async function main() {
  if (process.argv.slice(2).join(' ') !== '--apply') throw new Error('Uso: node scripts/deploy-memory-workflows.mjs --apply');
  // Obligatorio incluso en la primera activación; ninguna escritura externa antes.
  await run(process.execPath, ['--test', 'test/deploy-memory-workflows.test.mjs'], { timeout: 30000 });
  const runtime = ['src/toolkit-mcp.mjs', 'src/memory-mcp.mjs', 'toolkit/phantom/SKILL.md', 'toolkit/phantom-card.json', 'toolkit/phantom-card.md', 'toolkit/phantom-memory.json', 'toolkit/phantom-memory.md'];
  await safe(installed); await safe(data);
  const before = new Map(), overlay = new Map();
  for (const name of runtime) {
    const file = await safe(path.join(installed, name));
    before.set(file, await optional(file));
    overlay.set(name, name === 'src/toolkit-mcp.mjs' ? Buffer.from(patchToolkit(before.get(file)?.toString() ?? '')) : await readFile(path.join(source, name)));
  }
  assert.equal(patchToolkit(overlay.get(runtime[0]).toString()), overlay.get(runtime[0]).toString());
  const catalogFiles = ['skills.sqlite', 'skills.sqlite-wal', 'skills.sqlite-shm'].map(name => path.join(data, name));
  for (const file of catalogFiles) { await safe(file); before.set(file, await optional(file)); }
  const temporary = await mkdtemp(path.join(tmpdir(), 'phantom-memory-deploy-'));
  const receipt = { startedAt: new Date().toISOString(), status: 'preflight', installed, data, checks: [], files: [], recovery: 'Los .before contienen bytes previos; null significa archivo ausente. No restaurar SQLite sobre conexiones abiertas. catalog.sqlite es una copia consistente del catálogo anterior. El instalador conserva su propia semántica de propiedad y conflictos.' };
  let receiptFile;
  try {
    const staged = path.join(temporary, 'package'), state = path.join(temporary, 'state'), repo = path.join(temporary, 'repo');
    await cp(installed, staged, { recursive: true, dereference: false });
    for (const [name, bytes] of overlay) {
      const target = path.join(staged, name); await safe(target); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, bytes);
    }
    await run(process.execPath, ['--check', path.join(staged, 'src/toolkit-mcp.mjs')]);
    await mkdir(repo); await run('git', ['init', '--quiet', repo]);
    let oldTools;
    await rpc(installed, path.join(temporary, 'old-state'), repo, async ({ request }) => { oldTools = (await request('tools/list')).tools; });
    const tools = await smoke(staged, state, repo);
    for (const tool of oldTools) assert.deepEqual(tools.find(t => t.name === tool.name), tool, `Herramienta previa alterada: ${tool.name}`);
    receipt.conventionTools = oldTools.filter(t => /convention/.test(t.name)).map(t => t.name);
    receipt.checks.push('node --test test/deploy-memory-workflows.test.mjs', 'node --check staged toolkit', 'MCP initialize/tools/list; herramientas previas preservadas', 'memory add/query/edit/CAS/retire/history/reapertura en repo/data temporales');
    // Copia SQLite consistente, sin abrir el catálogo real en modo escritura.
    const catalogState = path.join(temporary, 'catalog'); await mkdir(catalogState);
    if (before.get(catalogFiles[0])) {
      const { DatabaseSync, backup } = await import('node:sqlite');
      const db = new DatabaseSync(catalogFiles[0], { readOnly: true });
      try { await backup(db, path.join(catalogState, 'skills.sqlite')); } finally { db.close(); }
    }
    const snapshot = await optional(path.join(catalogState, 'skills.sqlite'));
    const publications = [];
    for (const id of ['phantom-card', 'phantom-memory']) {
      const result = await cli(installed, catalogState, ['skill-publish', path.join(staged, `toolkit/${id}.json`), '--global']);
      assert.equal(result.active, true, `skill_inactive: ${id}`);
      publications.push(result);
    }
    receipt.preflightPublications = publications;
    receipt.checks.push('ambos manifiestos publicables; versiones inmutables compatibles con catálogo global');
    // dry-run del instalador instalado: detecta conflictos sin modificar el usuario.
    const installArgs = ['install', '--target', 'all', '--user'];
    const plan = await cli(installed, data, [...installArgs, '--dry-run']);
    await safe(plan.ledger); before.set(plan.ledger, await optional(plan.ledger));
    for (const action of plan.actions) { await safe(action.path); if (!before.has(action.path)) before.set(action.path, await optional(action.path)); }
    // Incluye archivos de bootstrap aunque el dry-run actual no detecte cambios.
    const status = await cli(installed, data, ['install-status', '--target', 'all', '--user']);
    for (const client of status.clients) for (const file of [client.config, ...(client.files ?? []).map(f => f.path)]) {
      await safe(file); if (!before.has(file)) before.set(file, await optional(file));
    }
    const backupDir = path.join(source, '.phantom/deploy-memory-workflows', new Date().toISOString().replaceAll(':', '-') + `-${process.pid}`);
    await safe(backupDir); await mkdir(backupDir, { recursive: true, mode: 0o700 });
    receiptFile = path.join(backupDir, 'receipt.json');
    let index = 0;
    for (const [file, bytes] of before) {
      const backupFile = bytes === null ? null : path.join(backupDir, `${index++}.before`);
      if (backupFile) await writeFile(backupFile, bytes, { mode: 0o600 });
      const planned = overlay.get(path.relative(installed, file));
      receipt.files.push({ path: file, realPath: await safe(file), beforeSha256: bytes === null ? null : hash(bytes), ...(planned ? { plannedSha256: hash(planned) } : {}), backup: backupFile });
    }
    if (snapshot) {
      const file = path.join(backupDir, 'catalog.sqlite');
      await writeFile(file, snapshot, { mode: 0o600 }); receipt.catalogSnapshot = { path: file, sha256: hash(snapshot) };
    }
    receipt.status = 'preflight-passed'; await writeFile(receiptFile, JSON.stringify(receipt, null, 2), { mode: 0o600 });
    // Detecta modificaciones concurrentes desde la captura (excepto sidecars SQLite volátiles).
    for (const [file, bytes] of before) {
      await safe(file);
      if (file.endsWith('-shm') || file.endsWith('-wal')) continue;
      assert.deepEqual(await optional(file), bytes, `concurrent_change: ${file}`);
    }
    // Publicar con la CLI instalada ANTES de sustituir runtime: un conflicto tardío aborta aquí.
    receipt.publications = [];
    for (const id of ['phantom-card', 'phantom-memory']) {
      const result = await cli(installed, data, ['skill-publish', path.join(staged, `toolkit/${id}.json`), '--global']);
      assert.equal(result.active, true);
      assert.deepEqual(result.ref, publications[receipt.publications.length].ref);
      receipt.publications.push(result);
    }
    // Publica el punto de entrada al final, cuando el módulo y cuerpos ya existen.
    const ordered = [...overlay].sort(([a], [b]) => Number(a === 'src/toolkit-mcp.mjs') - Number(b === 'src/toolkit-mcp.mjs'));
    for (const [name, bytes] of ordered) {
      const file = await safe(path.join(installed, name));
      if (!(await optional(file))?.equals(bytes)) { await writeFile(file, bytes); if (before.get(file) === null) await chmod(file, 0o644); }
      assert.deepEqual(await readFile(file), bytes, `write_integrity: ${file}`);
    }
    assert.equal(patchToolkit(await readFile(path.join(installed, 'src/toolkit-mcp.mjs'), 'utf8')), overlay.get('src/toolkit-mcp.mjs').toString());
    await run(process.execPath, ['--check', path.join(installed, 'src/toolkit-mcp.mjs')]);
    receipt.install = await cli(installed, data, installArgs);
    receipt.installStatus = await cli(installed, data, ['install-status', '--target', 'all', '--user']);
    assert.equal(receipt.installStatus.clients.length, 3);
    assert.ok(receipt.installStatus.clients.every(c => c.healthy), 'install-status no está healthy');
    await rpc(installed, data, source, async ({ request, call }) => {
      const current = (await request('tools/list')).tools;
      for (const tool of oldTools) assert.deepEqual(current.find(t => t.name === tool.name), tool);
      for (const [index, action] of ['card.prepare', 'memory.consolidate'].entries()) {
        const ref = receipt.publications[index].ref;
        const resolved = await call('skills_resolve', { action });
        assert.ok(resolved.skills.some(s => JSON.stringify(s.ref) === JSON.stringify(ref)), `No resuelve ${action}`);
        const loaded = await call('skills_load', { ref });
        assert.deepEqual(loaded.ref, ref);
        assert.equal(loaded.body, await readFile(path.join(staged, `toolkit/${ref.id}.md`), 'utf8'));
      }
    });
    for (const item of receipt.files) { const bytes = await optional(item.path); item.afterSha256 = bytes === null ? null : hash(bytes); }
    receipt.checks.push('CLI instalada skill-publish --global --data habitual (ambos manifiestos)', 'install --target all --user; install-status healthy', 'MCP instalado: resolve y load de refs exactas; cuerpos confirmados; conventions preservadas');
    receipt.status = 'applied';
    receipt.reconnect = 'Reconectar los MCP actuales para ver herramientas nuevas; no se han terminado esos procesos. El catálogo de skills ya es consultable por MCP abiertos.';
    console.log(JSON.stringify({ status: receipt.status, receipt: receiptFile, reconnect: receipt.reconnect }, null, 2));
  } catch (error) {
    receipt.status = receiptFile ? 'failed-after-preflight' : 'preflight-failed'; receipt.error = error.message;
    throw new Error(`${receipt.status}: ${error.message}${receiptFile ? `; backup/receipt: ${receiptFile}` : '; instalación no sustituida'}`);
  } finally {
    if (receiptFile) await writeFile(receiptFile, JSON.stringify(receipt, null, 2), { mode: 0o600 });
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
