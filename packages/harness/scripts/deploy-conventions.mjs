import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, open, readFile, readdir, readlink, realpath, rename, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { packageRoot, parsePackResult } from '../src/package-info.mjs';
import { canonicalArguments } from '../src/skills-mcp.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const ensure = (condition, message) => { if (!condition) throw new Error(message); };
const same = (a, b) => canonicalArguments(a) === canonicalArguments(b);
const sessionLimitation = 'Verificado por subprocess MCP instalado. Los procesos MCP ya abiertos conservan sus herramientas anteriores: requieren reconexión/reinicio del cliente; esta sesión no se recarga ni se termina.';

// Validación pura: incluso una invocación inválida no crea archivos en HOME.
export function parseArguments(argv, home = homedir()) {
  const values = new Map();
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    ensure(['--apply', '--prefix', '--data'].includes(key) && !values.has(key), `Argumento desconocido o duplicado: ${key}`);
    if (key === '--apply') values.set(key, true);
    else {
      const value = argv[++i];
      ensure(typeof value === 'string' && value.length > 0 && !value.includes('\\') && !value.includes('\0') &&
        !path.isAbsolute(value) && value.split('/').every(p => p && p !== '.' && p !== '..'), `Ruta insegura para ${key}`);
      values.set(key, value);
    }
  }
  ensure(values.get('--apply') === true, 'Se requiere opt-in --apply');
  ensure(values.get('--prefix') === '.local' && values.get('--data') === '.local/state/phantom',
    'Destinos autorizados exclusivamente: --prefix .local --data .local/state/phantom');
  return { prefix: path.resolve(home, values.get('--prefix')), data: path.resolve(home, values.get('--data')) };
}

export function runProcess(command, args, { cwd = packageRoot, timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = '', stderr = '', failure;
    const timer = setTimeout(() => { failure = new Error(`Timeout (${timeoutMs} ms): ${command} ${args.join(' ')}`); child.kill('SIGKILL'); }, timeoutMs);
    const collect = key => chunk => {
      if (key === 'out') stdout += chunk; else stderr += chunk;
      if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > 8 * 1024 * 1024) {
        failure = new Error(`Salida excesiva: ${command}`); child.kill('SIGKILL');
      }
    };
    child.stdout.on('data', collect('out')); child.stderr.on('data', collect('err'));
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (failure || code !== 0) reject(failure ?? new Error(`${command} terminó code=${code} signal=${signal}: ${stderr}`));
      else resolve({ command, args, code, stdout, stderr });
    });
  });
}

export class McpClient {
  constructor(cli, data, { timeoutMs = 10000 } = {}) {
    this.timeoutMs = timeoutMs; this.pending = new Map(); this.nextId = 0; this.stderr = ''; this.stopped = false;
    this.child = spawn(process.execPath, [cli, 'mcp', '--data', data], { stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    this.lines = createInterface({ input: this.child.stdout });
    this.child.stderr.on('data', chunk => { this.stderr = (this.stderr + chunk).slice(-16000); });
    this.lines.on('line', line => {
      try {
        ensure(Buffer.byteLength(line) <= 512000, 'Respuesta MCP excesiva');
        const value = JSON.parse(line), waiter = this.pending.get(value.id);
        if (!waiter) return;
        this.pending.delete(value.id); clearTimeout(waiter.timer);
        value.error ? waiter.reject(new Error(`RPC: ${value.error.message}`)) : waiter.resolve(value.result);
      } catch (error) { this.fail(error); this.child.kill('SIGKILL'); }
    });
    this.child.stdin.on('error', error => this.fail(error));
    this.exited = new Promise(resolve => {
      this.child.once('error', error => { this.stopped = true; this.fail(error); resolve({ error: error.message }); });
      this.child.once('close', (code, signal) => {
        this.stopped = true; this.fail(new Error(`MCP cerrado code=${code} signal=${signal}: ${this.stderr}`)); resolve({ code, signal });
      });
    });
  }
  fail(error) {
    for (const waiter of this.pending.values()) { clearTimeout(waiter.timer); waiter.reject(error); }
    this.pending.clear();
  }
  rpc(method, params = {}) {
    if (this.stopped) return Promise.reject(new Error('MCP ya cerrado'));
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id); reject(new Error(`Timeout RPC: ${method}`)); this.child.kill('SIGKILL');
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  async initialize() {
    const result = await this.rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'deploy-conventions', version: '1.0.0' } });
    ensure(result.serverInfo?.name === 'phantom-harness', 'Servidor MCP inesperado');
    this.child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    return result;
  }
  async call(name, args) {
    const result = await this.rpc('tools/call', { name, arguments: args });
    if (result.isError) throw new Error(`tools/call ${name}: ${result.content?.[0]?.text}`);
    return JSON.parse(result.content[0].text);
  }
  async close() {
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill('SIGKILL'), this.timeoutMs);
    try {
      const result = await this.exited;
      ensure(result.code === 0, `MCP no cerró limpiamente: ${JSON.stringify(result)} ${this.stderr}`);
      return result;
    } finally { clearTimeout(timer); this.lines.close(); }
  }
}

export async function probe(client, cli, data) {
  const initialized = await client.initialize();
  const { tools } = await client.rpc('tools/list');
  const memory = ['memory_add', 'memory_edit', 'memory_retire', 'memory_query'];
  const names = ['context', 'source', 'docs', 'skills_resolve', 'skills_load', 'skills_resource', 'tasks', ...memory, 'conventions_register', 'conventions_integrate', 'conventions_query'];
  ensure(same(tools.map(t => t.name).sort(), names.sort()), 'El MCP instalado debe anunciar exactamente catorce herramientas');
  for (const tool of tools) {
    if (memory.includes(tool.name)) {
      ensure(tool.annotations?.readOnlyHint === (tool.name === 'memory_query') && tool.annotations?.destructiveHint === (tool.name === 'memory_retire') &&
        tool.annotations?.openWorldHint === false, `Anotaciones incorrectas: ${tool.name}`);
      continue;
    }
    const writing = ['conventions_register', 'conventions_integrate'].includes(tool.name);
    ensure(tool.annotations?.readOnlyHint === !writing && tool.annotations?.destructiveHint === false &&
      tool.annotations?.openWorldHint === false && (!writing || tool.annotations.idempotentHint === false), `Anotaciones incorrectas: ${tool.name}`);
  }
  const runtime = await client.call('tasks', { operation: 'runtime' });
  ensure(runtime.managedEngine === 'opencode' && same(runtime.cli, [process.execPath, cli, '--data', data]), 'tasks.runtime no apunta al CLI instalado y data esperados');
  return { initialized, tools, runtime };
}

async function usingMcp(cli, data, fn) {
  const client = new McpClient(cli, data);
  let failed = false;
  try { return await fn(client); }
  catch (error) { failed = true; throw error; }
  finally { try { await client.close(); } catch (error) { if (!failed) throw error; } }
}

export async function smoke(cli, root) {
  const data = path.join(root, 'data'), workspace = path.join(root, 'repo');
  await mkdir(workspace); await runProcess('git', ['init', '--quiet', workspace], { cwd: root });
  const sources = [{ kind: 'conversation', value: 'Fixture aislada del smoke de despliegue; no es una norma real' }];
  const scope = { actions: [], paths: ['.'] };
  const base = { id: 'deploy-smoke', version: '0.1.0', description: 'Fixture temporal aislada', conventions: [
    { id: 'sample', text: 'Declaración de prueba aislada', scope, sources, checks: [], conflictsWith: [] },
  ] };
  let ref;
  const first = await usingMcp(cli, data, async client => {
    const protocol = await probe(client, cli, data);
    ref = (await client.call('conventions_register', { target: 'global', base })).ref;
    ensure(same((await client.call('conventions_query', { operation: 'base', ref })).base, base), 'Smoke: base incorrecta');
    const integration = { workspace, base: ref, expectedRevision: 0, reason: 'Adopción de fixture', sources, localConventions: [], decisions: [
      { conventionId: 'sample', state: 'adopted', reason: 'Smoke', sources, scope, checks: [] },
    ] };
    ensure((await client.call('conventions_integrate', integration)).revision === 1, 'Smoke: revisión inicial');
    ensure((await client.call('conventions_query', { workspace, operation: 'effective' })).effective.length === 1, 'Smoke: adopción no efectiva');
    let conflict = false;
    try { await client.call('conventions_integrate', integration); }
    catch (error) { if (!error.message.includes('conventions_revision_conflict')) throw error; conflict = true; }
    ensure(conflict, 'Smoke: revisión antigua aceptada');
    const revised = { ...integration, expectedRevision: 1, decisions: [{ ...integration.decisions[0], state: 'excepted', reason: 'Excepción de fixture' }] };
    ensure((await client.call('conventions_integrate', revised)).revision === 2, 'Smoke: revisión de excepción');
    const history = await client.call('conventions_query', { workspace, operation: 'history' });
    ensure(same(history.history.map(r => r.revision), [2, 1]), 'Smoke: historial incorrecto');
    return { protocol, conflictRejected: conflict, history };
  });
  const reopened = await usingMcp(cli, data, async client => {
    await client.initialize();
    const exact = await client.call('conventions_query', { operation: 'base', ref });
    const history = await client.call('conventions_query', { workspace, operation: 'history' });
    const current = await client.call('conventions_query', { workspace, operation: 'effective' });
    const historical = await client.call('conventions_query', { workspace, operation: 'effective', revision: 1 });
    ensure(same(exact.base, base) && same(history.history.map(r => r.revision), [2, 1]) && current.revision === 2 &&
      current.effective.length === 0 && historical.effective.length === 1, 'Smoke: persistencia tras reapertura incorrecta');
    return { exact, history, current, historical };
  });
  return { data, workspace, first, reopened, persistenceVerified: true };
}

// Rechaza enlaces en cada componente antes de escribir, también enlaces rotos.
export async function safeTreePath(root, target) {
  const relative = path.relative(root, target);
  ensure(relative && !relative.startsWith('..') && !path.isAbsolute(relative), `Destino fuera del ámbito: ${target}`);
  ensure(await realpath(root) === path.resolve(root), `Raíz enlazada inesperada: ${root}`);
  let current = root;
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    try { ensure(!(await lstat(current)).isSymbolicLink(), `Enlace inesperado: ${current}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

async function treeDigest(root) {
  const entries = [];
  async function visit(relative) {
    for (const name of (await readdir(path.join(root, relative))).sort()) {
      const key = path.join(relative, name), file = path.join(root, key), stat = await lstat(file);
      if (stat.isSymbolicLink()) entries.push([key, 'link', await readlink(file)]);
      else if (stat.isDirectory()) { entries.push([key, 'dir', stat.mode]); await visit(key); }
      else { ensure(stat.isFile(), `Archivo especial inesperado: ${file}`); entries.push([key, stat.mode, sha(await readFile(file))]); }
    }
  }
  await visit(''); return sha(canonicalArguments(entries));
}

async function durableJson(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(JSON.stringify(value, null, 2) + '\n'); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temporary, file);
  const directory = await open(path.dirname(file), 'r');
  try { await directory.sync(); } finally { await directory.close(); }
}

async function syncBackup(root) {
  for (const name of await readdir(root)) {
    const file = path.join(root, name), stat = await lstat(file);
    if (stat.isDirectory()) await syncBackup(file);
    else if (stat.isFile()) {
      const handle = await open(file, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    }
  }
  const handle = await open(root, 'r');
  try { await handle.sync(); } finally { await handle.close(); }
}

async function installedPaths(home, prefix, data) {
  const installed = path.join(prefix, 'lib/node_modules/phantom-harness'), cli = path.join(installed, 'bin/phantom.mjs'), bin = path.join(prefix, 'bin/phantom');
  await safeTreePath(home, installed); await safeTreePath(home, cli); await safeTreePath(home, data);
  for (const suffix of ['', '-wal', '-shm']) await safeTreePath(home, path.join(data, `conventions.sqlite${suffix}`));
  await safeTreePath(home, path.dirname(bin));
  ensure((await lstat(installed)).isDirectory() && await realpath(installed) === installed, 'Instalación inexistente o inesperada');
  await safeTreePath(home, path.join(installed, 'package.json'));
  const metadata = JSON.parse(await readFile(path.join(installed, 'package.json'), 'utf8'));
  ensure(metadata.name === 'phantom-harness' && metadata.bin?.phantom === 'bin/phantom.mjs' && (await lstat(cli)).isFile(), 'Paquete instalado inesperado');
  ensure((await lstat(bin)).isSymbolicLink() && await realpath(bin) === cli, 'El bin existente no enlaza al CLI previsto');
  return { installed, cli, bin, binLink: await readlink(bin), metadata };
}

async function clientStatus(cli, data) {
  const processResult = await runProcess(process.execPath, [cli, 'install-status', '--target', 'all', '--user', '--data', data, '--json']);
  const status = JSON.parse(processResult.stdout);
  ensure(status.data === data && status.clients?.length === 3 && status.clients.every(c => c.installed && c.healthy), 'install-status: los tres clientes existentes deben estar healthy');
  // healthy acredita config==ledger; comprobar además el argv que ese ledger fijó.
  const ledger = JSON.parse(await readFile(path.join(data, 'installations.json'), 'utf8'));
  const launches = [];
  for (const row of status.clients) {
    const records = Object.values(ledger.installations ?? {}).filter(r => r.target === row.target && r.scope === 'user');
    ensure(records.length === 1, `Registro de cliente inesperado: ${row.target}`);
    const config = records[0].config.installed;
    const argv = row.target === 'opencode' ? config.command : [config.command, ...(config.args ?? [])];
    ensure(Array.isArray(argv) && argv[1] === cli && argv.includes('mcp') && argv[argv.indexOf('--data') + 1] === data && argv.includes('--data'), `Cliente ${row.target}: CLI/data inesperados`);
    ensure(await realpath(argv[0]) === await realpath(process.execPath), `Cliente ${row.target}: Node inesperado`);
    launches.push({ target: row.target, argv });
  }
  return { processResult, status, launches };
}

export async function deploy(argv) {
  const home = homedir(), { prefix, data } = parseArguments(argv, home);
  const checkout = await realpath(packageRoot);
  // Este comando empaqueta fuentes: no ejecutarlo desde el paquete que va a reemplazar.
  ensure(checkout !== path.join(prefix, 'lib/node_modules/phantom-harness'), 'Ejecuta el despliegue desde el checkout fuente');
  const paths = await installedPaths(home, prefix, data);
  const evidence = path.join(checkout, '.phantom/deploy-conventions'), packages = path.join(checkout, '.phantom/packages');
  await safeTreePath(checkout, evidence); await safeTreePath(checkout, packages);
  await mkdir(evidence, { recursive: true, mode: 0o700 }); await mkdir(packages, { recursive: true, mode: 0o700 });
  const attempt = path.join(evidence, `${new Date().toISOString().replaceAll(':', '-')}-${randomUUID()}`);
  await mkdir(attempt, { mode: 0o700 });
  const receiptFile = path.join(attempt, 'receipt.json');
  const receipt = { startedAt: new Date().toISOString(), status: 'started', checkout, prefix, data, paths, receiptFile, sessionLimitation, results: {} };
  const save = () => durableJson(receiptFile, receipt);
  await save();
  let temporary;
  try {
    receipt.results.clientsBefore = await clientStatus(paths.cli, data); await save();
    const base = JSON.parse(await readFile(path.join(checkout, 'examples/convencions.json'), 'utf8'));
    receipt.reference = { scope: 'global', id: base.id, version: base.version, sha256: sha(canonicalArguments(base)) };
    const sourceMetadata = JSON.parse(await readFile(path.join(checkout, 'package.json'), 'utf8'));
    ensure(sourceMetadata.name === 'phantom-harness' && /^\d+\.\d+\.\d+$/.test(sourceMetadata.version), 'Metadatos del checkout inesperados');
    const expectedFilename = `phantom-harness-${sourceMetadata.version}.tgz`;
    await safeTreePath(checkout, path.join(packages, expectedFilename));
    const packProcess = await runProcess('npm', ['pack', '--json', '--pack-destination', packages], { cwd: checkout });
    const packed = parsePackResult(packProcess.stdout);
    ensure(packed.name === 'phantom-harness' && packed.filename === expectedFilename &&
      packed.files.every(f => !/(^|\/)(\.phantom|node_modules|reports|research_notes)(\/|$)|\.sqlite(?:-|$)|(^|\/)\.env(?:\.|$)/.test(f.path)), 'npm pack: paquete inesperado');
    const tgz = path.join(packages, packed.filename);
    await safeTreePath(checkout, tgz);
    receipt.package = { path: tgz, sha256: sha(await readFile(tgz)), packed, process: packProcess }; await save();
    const backup = path.join(attempt, 'package-backup');
    const beforeHash = await treeDigest(paths.installed);
    await cp(paths.installed, backup, { recursive: true, dereference: false, verbatimSymlinks: true, errorOnExist: true, force: false, preserveTimestamps: true });
    ensure(await treeDigest(backup) === beforeHash && await treeDigest(paths.installed) === beforeHash, 'El respaldo no coincide o la instalación cambió durante la copia');
    await syncBackup(backup);
    receipt.backup = { path: backup, treeSha256: beforeHash, binLink: paths.binLink,
      recovery: `Copia recuperable del paquete previo en ${backup}; destino original ${paths.installed}; enlace ${paths.bin} -> ${paths.binLink}. La restauración es manual, con los clientes cerrados.` };
    receipt.status = 'backed-up'; await save();
    await installedPaths(home, prefix, data);
    const installArgs = ['install', '-g', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', tgz];
    receipt.results.installAttempt = { command: 'npm', args: installArgs, startedAt: new Date().toISOString() }; await save();
    receipt.results.install = await runProcess('npm', installArgs);
    receipt.status = 'installed'; await save();
    await installedPaths(home, prefix, data);
    const hashes = [];
    for (const entry of packed.files) {
      ensure(!path.isAbsolute(entry.path) && !entry.path.split('/').includes('..'), 'Ruta de paquete insegura');
      const source = path.join(checkout, entry.path), target = path.join(paths.installed, entry.path);
      await safeTreePath(home, target);
      const sourceHash = sha(await readFile(source)), installedHash = sha(await readFile(target));
      ensure(sourceHash === installedHash, `Contenido instalado distinto al checkout empaquetado: ${entry.path}`);
      hashes.push({ path: entry.path, sha256: installedHash });
    }
    receipt.results.installedFiles = hashes; await save();
    temporary = await mkdtemp(path.join(tmpdir(), 'phantom-deploy-conventions-'));
    receipt.results.smoke = await smoke(paths.cli, temporary); await save();
    receipt.results.realRegistration = await usingMcp(paths.cli, data, async client => {
      const protocol = await probe(client, paths.cli, data);
      const registered = await client.call('conventions_register', { target: 'global', base, sha256: receipt.reference.sha256 });
      ensure(same(registered.ref, receipt.reference) && same(registered.base, base), 'Registro real no coincide con la base');
      return { protocol, registered };
    });
    await save();
    receipt.results.realReopened = await usingMcp(paths.cli, data, async client => {
      await client.initialize();
      const exact = await client.call('conventions_query', { operation: 'base', ref: receipt.reference });
      let offset = 0, found = false, pages = [];
      for (;;) {
        const page = await client.call('conventions_query', { operation: 'bases', offset, limit: 100 });
        pages.push(page); found ||= page.bases.some(row => same(row.ref, receipt.reference));
        if (!page.truncated) break;
        ensure(page.bases.length > 0, 'Catálogo sin progreso'); offset += page.bases.length;
      }
      ensure(found && same(exact.base, base), 'Persistencia real: referencia exacta o catálogo incorrectos');
      return { exact, pages, persistenceVerified: true };
    });
    receipt.results.clientsAfter = await clientStatus(paths.cli, data);
    receipt.status = 'verified'; receipt.finishedAt = new Date().toISOString(); await save();
    return receipt;
  } catch (error) {
    receipt.status = 'failed'; receipt.error = error.message; receipt.finishedAt = new Date().toISOString(); await save();
    throw new Error(`${error.message}\nRecibo: ${receiptFile}\nBackup: ${receipt.backup?.path ?? 'no se sustituyó la instalación antes de acreditar un backup'}`, { cause: error });
  } finally { if (temporary) await rm(temporary, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const receipt = await deploy(process.argv.slice(2));
    console.log(JSON.stringify({ status: receipt.status, receipt: receipt.receiptFile, backup: receipt.backup.path, reference: receipt.reference, sessionLimitation }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
