import { mkdir, mkdtemp, rm, readFile, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { stopProcess } from './checks.mjs';
import { spawnOwned } from './managed-process.mjs';
import { spentFromTokens } from './engine-rules.mjs';
import { contextCapConfig, defaultCatalogFile, readOpenCodeCatalog } from './opencode-catalog.mjs';

const guardFile = fileURLToPath(new URL('../integrations/opencode/guard.mjs', import.meta.url));

// OpenCode espera a instalar @opencode-ai/plugin antes de cargar plugins locales.
// Un perfil efímero vacío convertía cada arranque en dos instalaciones de npm.
// Aprovisionamos su SDK desde la dependencia fijada del harness, sin red ni
// configuración de usuario. El lock describe el enlace realmente instalado.
async function prepareConfig(directory) {
  const plugin = path.dirname(path.dirname(fileURLToPath(import.meta.resolve('@opencode-ai/plugin'))));
  const metadata = JSON.parse(await readFile(path.join(plugin, 'package.json'), 'utf8'));
  const manifest = { name: 'phantom-managed-opencode', private: true, dependencies: { [metadata.name]: metadata.version } };
  await mkdir(path.join(directory, 'node_modules/@opencode-ai'), { recursive: true });
  await symlink(plugin, path.join(directory, 'node_modules/@opencode-ai/plugin'), 'dir');
  await writeFile(path.join(directory, 'package.json'), JSON.stringify(manifest), { mode: 0o600 });
  await writeFile(path.join(directory, 'package-lock.json'), JSON.stringify({ name: manifest.name, lockfileVersion: 3, requires: true,
    packages: { '': manifest, 'node_modules/@opencode-ai/plugin': { resolved: plugin, link: true }, [plugin]: metadata } }), { mode: 0o600 });
}

export function loopbackRequest(url, { method, headers, body, signal }) {
  return new Promise((resolve, reject) => {
    // Los turnos pueden tardar más de cinco minutos en enviar las cabeceras.
    // Solo el AbortSignal limita la espera, tanto de cabeceras como de cuerpo.
    const request = http.request(url, { method, headers, signal, timeout: 0 }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.once('error', reject);
      response.once('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    request.once('error', reject);
    request.end(body);
  });
}

export async function httpJson({ base, directory, auth, method, route, body, signal = AbortSignal.timeout(30000) }) {
  const url = new URL(route, base); url.searchParams.set('directory', directory);
  let response;
  try {
    response = await loopbackRequest(url, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch (error) { throw new Error(`OpenCode ${method} ${route}: ${error.message}`, { cause: error }); }
  if (response.status < 200 || response.status >= 300) throw new Error(`OpenCode ${method} ${route}: ${response.status} ${response.text}`);
  if (response.status === 204) return null;
  return JSON.parse(response.text);
}

// Herramientas por carril (segunda defensa; el gate ya niega lo que el contrato no autoriza). Mismo reparto que
// claudeTools de claude-code.mjs: conversation sin herramientas, edición solo en direct, bash solo si el contrato
// lo autoriza y las herramientas de Phantom según capacidades.
export function openCodePermission({ lane, capabilities } = {}) {
  if (lane === 'conversation') return { '*': 'deny' };
  return { '*': 'deny', read: 'allow', glob: 'allow', grep: 'allow', list: 'allow', ...(lane === 'direct' ? { edit: 'allow' } : {}),
    ...(capabilities?.knowledge ? { phantom_context: 'allow', phantom_source: 'allow' } : {}),
    ...(capabilities?.skills ? { phantom_skills_resolve: 'allow', phantom_skills_load: 'allow', phantom_skills_resource: 'allow' } : {}),
    ...(capabilities?.bash ? { bash: 'allow' } : {}),
  };
}

// Entorno del motor: solo lo necesario, como Claude Code (claude-code.mjs). OpenCode lee su auth.json y su base de
// datos en XDG_DATA_HOME (por omisión ~/.local/share/opencode) y su catálogo en XDG_CACHE_HOME, así que esas rutas
// pasan; XDG_CONFIG_HOME se sustituye por el perfil aislado. Credenciales: OPENROUTER_API_KEY y lo que el llamador
// pase explícitamente en `env`. Las variables OPENCODE_* del operador (p. ej. OPENCODE_DB) pasan salvo las que
// cambian el contrato o el cálculo del tope de contexto.
const ENGINE_ENV = ['HOME', 'USER', 'LOGNAME', 'PATH', 'SHELL', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'TZ', 'TMPDIR', 'TEMP', 'TMP',
  'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_RUNTIME_DIR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'ALL_PROXY', 'all_proxy', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'OPENROUTER_API_KEY'];
const ENGINE_ENV_BLOCKED = new Set(['OPENCODE_CONFIG', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_CONFIG_DIR', 'OPENCODE_PURE', 'OPENCODE_PERMISSION', 'OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX']);

export function engineEnv(source = process.env, explicit = {}) {
  const result = {};
  for (const key of ENGINE_ENV) if (source[key] !== undefined) result[key] = source[key];
  for (const [key, value] of Object.entries(source)) if (key.startsWith('OPENCODE_') && !ENGINE_ENV_BLOCKED.has(key) && value !== undefined) result[key] = value;
  for (const [key, value] of Object.entries(explicit ?? {})) if (value !== undefined) result[key] = value;
  for (const key of ENGINE_ENV_BLOCKED) delete result[key];
  return result;
}

export async function startOpenCode({ root, gate, budget, provider = {}, binary = 'opencode', env = {}, diagnostics = false, signal, tracker, lane, model, models = [], catalogFile }) {
  signal?.throwIfAborted();
  for (const key of Object.keys(provider)) if (!['provider', 'providers'].includes(key)) throw new Error('La configuración adicional solo admite provider/providers');
  // Tope de contexto: OpenCode compacta solo con el límite del modelo; se baja para que salte en CONTEXT_CAP.
  const catalog = await readOpenCodeCatalog(catalogFile ?? defaultCatalogFile({ ...process.env, ...env }));
  const { provider: capped, caps: contextCaps } = contextCapConfig([model, ...models], catalog, { base: provider.provider });
  const temp = await mkdtemp(path.join(tmpdir(), 'phantom-opencode-'));
  try { await prepareConfig(path.join(temp, 'config/opencode')); signal?.throwIfAborted(); }
  catch (error) { await rm(temp, { recursive: true, force: true }); throw error; }
  const password = randomBytes(32).toString('hex');
  const config = {
    $schema: 'https://opencode.ai/config.json', ...provider, ...(Object.keys(capped).length ? { provider: capped } : {}),
    share: 'disabled', autoupdate: false, snapshot: false, formatter: false, lsp: false,
    plugin: [guardFile],
    agent: {
      phantom: { mode: 'primary', description: 'Ejecutor del contrato de Phantom', steps: budget.maxTurns, permission: openCodePermission({ lane: lane ?? 'inspect', capabilities: gate.capabilities }) },
      title: { disable: true },
    },
    ...(gate.capabilities?.skills ? { mcp: { phantom_skills: { type: 'remote', url: `${gate.url}/mcp/skills`, enabled: true, headers: { Authorization: `Bearer ${gate.token}` } } } } : {}),
  };
  const childEnv = engineEnv(process.env, env);
  Object.assign(childEnv, {
    XDG_CONFIG_HOME: path.join(temp, 'config'), OPENCODE_CONFIG_DIR: path.join(temp, 'config/opencode'),
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
    OPENCODE_SERVER_USERNAME: 'phantom', OPENCODE_SERVER_PASSWORD: password,
    PHANTOM_CONTROL_URL: gate.url, PHANTOM_CONTROL_TOKEN: gate.token,
  });
  const args = ['serve', ...(diagnostics ? ['--print-logs', '--log-level', 'DEBUG'] : []), '--hostname', '127.0.0.1', '--port', '0'];
  let managed;
  try { if (tracker) managed = await tracker.prepare({ kind: 'engine', command: binary, args, cwd: root, env: childEnv, signal }); }
  catch (error) { await rm(temp, { recursive: true, force: true }); throw error; }
  const child = managed?.child ?? spawnOwned('engine', binary, args, { cwd: root, env: childEnv, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '', stderr = '', closed = false;
  const exited = managed ? managed.closed.then(result => { closed = true; return result; }) : new Promise(resolve => child.once('close', () => { closed = true; resolve(); }));
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
  const stop = async () => {
    stopProcess(child);
    const timer = setTimeout(() => stopProcess(child, 'SIGKILL'), 2000);
    const outcome = await exited; clearTimeout(timer);
    await rm(temp, { recursive: true, force: true });
    if (outcome?.error) throw new Error(`process_guard: ${outcome.error}`);
  };
  let base;
  try {
    base = await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(reject, new Error(`OpenCode no inició: ${stderr}`)), 30000);
      const abort = () => finish(reject, signal.reason ?? new Error('Arranque cancelado'));
      const finish = (fn, value) => {
        if (settled) return; settled = true;
        clearTimeout(timer); signal?.removeEventListener('abort', abort); fn(value);
      };
      child.stdout.on('data', chunk => {
        output = (output + chunk).slice(-20000);
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) finish(resolve, match[0]);
      });
      child.once('error', error => finish(reject, error));
      child.once('exit', code => finish(reject, new Error(`OpenCode terminó (${code}): ${stderr}`)));
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
      if (managed) { try { managed.start(); } catch (error) { finish(reject, error); } }
    });
  } catch (error) { await stop(); throw error; }
  const auth = `Basic ${Buffer.from(`phantom:${password}`).toString('base64')}`;
  async function request(method, route, body, signal = AbortSignal.timeout(30000)) {
    if (closed) throw new Error(`OpenCode terminó: ${stderr}`);
    if (managed) signal = AbortSignal.any([signal, managed.failureSignal]);
    return httpJson({ base, directory: root, auth, method, route, body, signal });
  }
  return { request, stop, base, pid: child.pid, contextCaps, get diagnostics() { return stderr; } };
}

export function modelRef(value) {
  if (typeof value !== 'string' || !/^[^/]+\/.+$/.test(value)) throw new Error('Modelo requerido con formato proveedor/modelo');
  const slash = value.indexOf('/');
  return { providerID: value.slice(0, slash), modelID: value.slice(slash + 1) };
}

/**
 * Comprueba en GET /provider que el modelo existe y su proveedor está conectado y, con `variant`, que el modelo la
 * tiene (OpenCode calcula las variantes por modelo; una desconocida se ignoraría en silencio). Devuelve la entrada
 * del modelo (capabilities, limit, variants) para quien necesite sus capacidades.
 */
export async function assertModelAvailable(engine, model, signal, { variant } = {}) {
  const { providerID, modelID } = modelRef(model);
  const catalog = await engine.request('GET', '/provider', undefined, signal);
  if (!Array.isArray(catalog?.all) || !Array.isArray(catalog?.connected)) {
    throw new Error('model_capabilities_unavailable: OpenCode no devolvió all/connected en /provider; revisa la versión del motor');
  }
  const provider = catalog.all.find(item => item.id === providerID);
  if (!provider || !catalog.connected.includes(providerID) || !Object.hasOwn(provider.models ?? {}, modelID)) {
    throw new Error(`model_unavailable: ${model}; proveedor no conectado o modelo ausente en /provider. Revisa autenticación/configuración y el ID del modelo; sin fallback ni reintento automático`);
  }
  const info = provider.models[modelID];
  if (variant !== undefined && variant !== null) {
    const variants = Object.keys(info?.variants ?? {});
    if (!variants.includes(variant)) {
      throw new Error(`model_variant_unavailable: ${model} no tiene la variante ${JSON.stringify(variant)}; ${variants.length ? `admite ${variants.join('|')}` : 'no declara variantes: omite variant para usar su comportamiento por defecto'}`);
    }
  }
  return info;
}

// budget.maxTokens: input + cache write + output + reasoning, sin cache read (engine-rules.spentFromTokens),
// la misma fórmula que Claude Code.
export function spentTokens(messages) {
  const seen = new Set();
  let spent = 0;
  for (const { info } of messages) {
    if (info?.role !== 'assistant' || info.id != null && seen.has(info.id)) continue;
    if (info.id != null) seen.add(info.id);
    const value = spentFromTokens(info.tokens);
    if (value === null) return null;
    spent += value;
  }
  return spent;
}

export function usage(messages) {
  const seen = new Set();
  const reports = [];
  for (const { info } of messages) {
    if (info?.role !== 'assistant' || info.id != null && seen.has(info.id)) continue;
    if (info.id != null) seen.add(info.id);
    reports.push({ messageId: info.id, model: info.modelID, provider: info.providerID, tokens: info.tokens ?? null, cost: info.cost ?? null });
  }
  return { source: 'opencode_message_usage', reports, estimatedCost: reports.length && reports.every(r => Number.isFinite(r.cost)) ? reports.reduce((sum, r) => sum + r.cost, 0) : null, note: 'Coste reportado por OpenCode; no acredita cargo de factura. Los contadores originales se conservan sin renormalizar.' };
}
