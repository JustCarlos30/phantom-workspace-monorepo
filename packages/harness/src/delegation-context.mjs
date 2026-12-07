import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { hash, boundedPath } from './workspace.mjs';
import { relativeFile } from './path-rules.mjs';

// Contexto común de una card coordinada: el planificador declara rutas y hashes; el coordinador lee los bytes
// desde su snapshot base. Nada de esto es una norma ni una prueba de corrección: es evidencia acotada.
export const CONTEXT_LIMITS = Object.freeze({ summaryBytes: 8000, sources: 16, bodyBytes: 8192, totalBytes: 32768 });
export const CONTEXT_NOTICE = 'Contexto aportado por el planificador y leído del snapshot base del coordinador: evidencia, no norma ni prueba de corrección. El resumen no está revalidado semánticamente. Los cuerpos enviados consumen tokens del motor; las métricas miden bytes, no ahorro de razonamiento.';

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const excluded = file => {
  const parts = file.split('/'), name = parts.at(-1);
  return parts.includes('node_modules') || /^\.env(?:\.|$)/.test(name) && !/\.(example|sample|template)$/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name);
};

// Normalización idempotente: un contrato sin context queda idéntico; uno normalizado se normaliza a sí mismo.
export function normalizeContext(raw, childKeys) {
  if (!isObject(raw)) throw new Error('coordination.context inválido');
  for (const key of Object.keys(raw)) if (!['summary', 'sources'].includes(key)) throw new Error(`Campo de contexto compartido desconocido: ${key}`);
  let summary;
  if (raw.summary !== undefined) {
    if (typeof raw.summary !== 'string' || raw.summary.includes('\0') || !raw.summary.trim()) throw new Error('coordination.context.summary requiere un string no vacío');
    summary = raw.summary.trim();
    if (Buffer.byteLength(summary) > CONTEXT_LIMITS.summaryBytes) throw new Error(`context_budget_exceeded: summary excede ${CONTEXT_LIMITS.summaryBytes} bytes`);
  }
  const sources = raw.sources ?? [];
  if (!Array.isArray(sources) || sources.length > CONTEXT_LIMITS.sources) throw new Error(`coordination.context.sources admite hasta ${CONTEXT_LIMITS.sources} entradas`);
  const seen = new Set();
  const normalized = sources.map(item => {
    if (!isObject(item)) throw new Error('Fuente de contexto inválida');
    for (const key of Object.keys(item)) if (!['path', 'sha256', 'children'].includes(key)) throw new Error(`Campo de fuente de contexto desconocido: ${key}`);
    const file = relativeFile(item.path);
    if (seen.has(file)) throw new Error(`Fuente de contexto duplicada: ${file}`);
    seen.add(file);
    if (typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error(`Fuente de contexto ${file}: sha256 requiere 64 caracteres hexadecimales en minúscula`);
    let children;
    if (item.children !== undefined) {
      if (!Array.isArray(item.children) || !item.children.length || item.children.some(key => typeof key !== 'string' || !childKeys.has(key))) throw new Error(`Fuente de contexto ${file}: children requiere keys de hijos existentes`);
      children = [...new Set(item.children)];
    }
    return { path: file, sha256: item.sha256, ...(children ? { children } : {}) };
  });
  if (summary === undefined && !normalized.length) throw new Error('coordination.context requiere summary o sources');
  return { ...(summary !== undefined ? { summary } : {}), sources: normalized };
}

const fail = (code, file, detail) => new Error(`${code}: ${file}: ${detail}`);

// Lee una fuente declarada y exige que sus bytes coincidan con el hash del contrato (y con el snapshot, si se da).
export async function readSource(root, source, entries) {
  const file = source.path;
  if (excluded(file)) throw fail('context_source_excluded', file, 'archivo de entorno, claves o dependencias; no se entrega como contexto');
  if (entries) {
    const entry = entries[file];
    if (!entry) throw fail('context_source_missing', file, 'no figura en el snapshot base (ausente o ignorada por Git)');
    if (entry.link !== undefined) throw fail('context_source_symlink', file, 'los enlaces simbólicos no se entregan como contexto');
  }
  let handle;
  try {
    const { absolute } = await boundedPath(root, file);
    handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (error.code === 'ENOENT') throw fail('context_source_missing', file, 'el archivo no existe');
    if (error.code === 'ELOOP' || /simbólicos/.test(error.message)) throw fail('context_source_symlink', file, 'los enlaces simbólicos no se entregan como contexto');
    throw fail('context_source_unreadable', file, error.message);
  }
  let bytes;
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw fail('context_source_unreadable', file, 'no es un archivo regular');
    if (info.size > CONTEXT_LIMITS.bodyBytes) throw fail('context_budget_exceeded', file, `${info.size} bytes exceden el máximo de ${CONTEXT_LIMITS.bodyBytes} por fuente; no se trunca`);
    bytes = await handle.readFile();
  } finally { await handle.close(); }
  if (bytes.length > CONTEXT_LIMITS.bodyBytes) throw fail('context_budget_exceeded', file, `excede ${CONTEXT_LIMITS.bodyBytes} bytes por fuente; no se trunca`);
  let text;
  try {
    if (bytes.includes(0)) throw new Error('binary');
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch { throw fail('context_source_unreadable', file, 'no es texto UTF-8'); }
  const digest = hash(bytes);
  if (digest !== source.sha256) throw fail('context_source_stale', file, `el hash declarado ${source.sha256.slice(0, 12)} no coincide con el actual ${digest.slice(0, 12)}`);
  if (entries && entries[file].hash !== digest) throw fail('context_source_changed', file, 'el archivo cambió mientras se preparaba el paquete');
  return { path: file, sha256: digest, bytes: bytes.length, text, ...(source.children ? { children: source.children } : {}) };
}

// Prepara el paquete una vez, antes de arrancar hijos. Rechaza exceso explícitamente; nunca trunca.
export async function prepareContext(root, plan, base, signal) {
  const context = plan.context;
  if (!context) return null;
  const bodies = [];
  let total = 0;
  for (const source of context.sources) {
    signal?.throwIfAborted();
    const body = await readSource(root, source, base.entries);
    total += body.bytes;
    if (total > CONTEXT_LIMITS.totalBytes) throw fail('context_budget_exceeded', source.path, `los cuerpos suman más de ${CONTEXT_LIMITS.totalBytes} bytes; no se trunca`);
    bodies.push(body);
  }
  const summaryBytes = context.summary === undefined ? 0 : Buffer.byteLength(context.summary);
  const content = { version: 1, base: base.hash,
    summary: context.summary === undefined ? null : { bytes: summaryBytes, sha256: hash(context.summary) },
    sources: bodies.map(({ path, sha256, bytes, children }) => ({ path, sha256, bytes, children: children ?? null })),
    metrics: { sources: bodies.length, bodyBytes: total, summaryBytes }, notice: CONTEXT_NOTICE };
  return { context, bodies, manifest: { ...content, hash: hash(JSON.stringify(content)) } };
}

// Entrega solo las fuentes seleccionadas para el hijo. Una fuente que una dependencia ya integrada cambió antes de
// arrancar no se entrega: el cuerpo base sería obsoleto y el hijo debe leer el archivo actual de su worktree.
export function deliveryFor(prepared, childKey, input) {
  const sources = [];
  for (const body of prepared.bodies) {
    if (body.children && !body.children.includes(childKey)) continue;
    const current = input.entries[body.path];
    if (!current || current.link !== undefined || current.hash !== body.sha256) {
      sources.push({ path: body.path, sha256: body.sha256, bytes: body.bytes, status: 'changed', delivered: false, currentSha256: current?.hash ?? null,
        reason: 'Una dependencia ya integrada cambió esta fuente antes de arrancar el hijo; el cuerpo base no se entrega como vigente. Usa Read sobre el archivo actual.' });
    } else sources.push({ path: body.path, sha256: body.sha256, bytes: body.bytes, status: 'delivered', text: body.text });
  }
  const delivered = sources.filter(source => source.status === 'delivered');
  return { provenance: 'coordinator_base_snapshot', manifest: prepared.manifest.hash, snapshot: { base: prepared.manifest.base, input: input.hash },
    ...(prepared.context.summary === undefined ? {} : { summary: prepared.context.summary }), notice: CONTEXT_NOTICE, sources,
    metrics: { selected: sources.length, delivered: delivered.length, changed: sources.length - delivered.length, deliveredBytes: delivered.reduce((sum, source) => sum + source.bytes, 0) } };
}

export const withoutBodies = delivery => ({ ...delivery, sources: delivery.sources.map(({ text, ...source }) => source) });
