// Catálogo de modelos que OpenCode guarda en caché (models.dev, `~/.cache/opencode/models.json`) y el tope de
// contexto de Phantom traducido a la configuración de OpenCode. Solo lee; nunca escribe en la caché de OpenCode.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { CONTEXT_CAP } from './engine-rules.mjs';

// Constantes de OpenCode 1.19.0 (leídas del binario, ProviderTransform y SessionCompaction):
//   maxOutputTokens(model) = min(limit.output, OUTPUT_TOKEN_MAX) || OUTPUT_TOKEN_MAX, con OUTPUT_TOKEN_MAX = 32000
//   usable = limit.input ? limit.input - (compaction.reserved ?? min(20000, maxOutputTokens)) : limit.context - maxOutputTokens
//   isOverflow = (tokens.total || input + output + cache.read + cache.write) >= usable  → compactación automática
// OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX cambiaría OUTPUT_TOKEN_MAX: startOpenCode no la deja pasar al motor.
export const OPENCODE_OUTPUT_TOKEN_MAX = 32000;
export const OPENCODE_RESERVED_MAX = 20000;

export function defaultCatalogFile(env = process.env, home = homedir()) {
  if (env.PHANTOM_OPENCODE_MODELS) return path.resolve(env.PHANTOM_OPENCODE_MODELS);
  return path.join(env.XDG_CACHE_HOME ? path.resolve(env.XDG_CACHE_HOME) : path.join(home, '.cache'), 'opencode/models.json');
}

/** Catálogo `{ <proveedor>: { models: { <id>: { limit, modalities, ... } } } }` o null si no existe o no se puede leer. */
export async function readOpenCodeCatalog(file = defaultCatalogFile()) {
  let text;
  try { text = await readFile(file, 'utf8'); }
  catch (error) { if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) return null; throw error; }
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

const split = model => {
  const slash = typeof model === 'string' ? model.indexOf('/') : -1;
  return slash > 0 ? { providerID: model.slice(0, slash), modelID: model.slice(slash + 1) } : null;
};

/** Entrada del catálogo para `proveedor/modelo`, o null. */
export function catalogModel(catalog, model) {
  const ref = split(model);
  const entry = ref && catalog?.[ref.providerID]?.models?.[ref.modelID];
  return entry && typeof entry === 'object' ? entry : null;
}

const positive = value => Number.isSafeInteger(value) && value > 0 ? value : null;
const maxOutput = output => Math.min(output ?? 0, OPENCODE_OUTPUT_TOKEN_MAX) || OPENCODE_OUTPUT_TOKEN_MAX;

/**
 * Límite que se escribe en la configuración de OpenCode para que su compactación automática salte con el contexto
 * del último paso en `cap` o antes. Nunca supera la ventana real (context/input) y conserva el output real.
 * Devuelve null si el catálogo no da una ventana utilizable.
 */
export function cappedLimit(limit, cap = CONTEXT_CAP) {
  const context = positive(limit?.context), output = positive(limit?.output), input = positive(limit?.input);
  if (!context || !Number.isSafeInteger(cap) || cap < 1) return null;
  const out = maxOutput(output);
  const capped = { context: Math.min(context, cap + out), output: output ?? 0 };
  if (input) capped.input = Math.min(input, cap + Math.min(OPENCODE_RESERVED_MAX, out));
  return capped;
}

/** Contexto a partir del cual OpenCode compacta con ese límite (la misma cuenta que su isOverflow). */
export function overflowThreshold(limit) {
  const context = positive(limit?.context);
  if (!context) return null;
  const out = maxOutput(positive(limit.output));
  return positive(limit.input) ? Math.max(0, limit.input - Math.min(OPENCODE_RESERVED_MAX, out)) : Math.max(0, context - out);
}

/** true/false si el catálogo declara la entrada de imágenes del modelo; null si no lo sabe. */
export function acceptsImages(entry) {
  const input = entry?.modalities?.input;
  if (Array.isArray(input)) return input.includes('image');
  if (entry?.capabilities?.input && typeof entry.capabilities.input.image === 'boolean') return entry.capabilities.input.image;
  return null;
}

/**
 * Configuración `provider` de OpenCode con el tope aplicado a cada modelo (ejecutor, peldaños, judge).
 * `base` es la configuración `provider` del operador (--provider-config): se conserva y solo se baja `limit`.
 * Devuelve { provider, caps } con un registro por modelo: aplicado, o por qué no.
 */
export function contextCapConfig(models, catalog, { base = {}, cap = CONTEXT_CAP } = {}) {
  const provider = structuredClone(base ?? {}), caps = [];
  for (const model of [...new Set(models.filter(Boolean))]) {
    const ref = split(model);
    if (!ref || model.startsWith('claude-code/')) continue;
    const declared = provider[ref.providerID]?.models?.[ref.modelID];
    const entry = catalogModel(catalog, model);
    // Un modelo propio del operador (p. ej. un proveedor local de pruebas) trae su límite en la configuración.
    const real = entry?.limit ?? declared?.limit;
    const limit = cappedLimit(real && declared?.limit ? {
      context: Math.min(...[real.context, declared.limit.context].filter(positive)),
      output: positive(declared.limit.output) ?? real.output,
      input: [real.input, declared.limit.input].filter(positive).length ? Math.min(...[real.input, declared.limit.input].filter(positive)) : undefined,
    } : real, cap);
    if (!limit) { caps.push({ model, applied: false, reason: entry || declared ? 'sin limit.context en el catálogo' : 'modelo ausente del catálogo de OpenCode' }); continue; }
    provider[ref.providerID] ??= {};
    provider[ref.providerID].models ??= {};
    provider[ref.providerID].models[ref.modelID] = { ...declared, limit };
    caps.push({ model, applied: true, window: positive(real.context), limit, compactsAt: overflowThreshold(limit) });
  }
  return { provider, caps };
}
