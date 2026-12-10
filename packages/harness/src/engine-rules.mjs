// Reglas puras compartidas por los dos motores (Claude Code y OpenCode). Sin imports: lo pueden usar el contrato,
// el ruteo de modelos, la cola de cuota y el main de Electron sin arrastrar ciclos ni runtime.

// Tope de contexto por turno de cada sesión (input + cache read + cache write, sin output). Al cruzarlo, la sesión
// compacta. Decisión de Carlos del 2026-12-10; la app de escritorio aplica el mismo valor en sus sesiones.
export const CONTEXT_CAP = 140000;

// Proveedor único de OpenCode en Phantom: OpenRouter (`openrouter/<proveedor>/<modelo>[:etiqueta]`).
export const OPENROUTER = 'openrouter';
const singleSlash = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;
// Los ids de OpenRouter llevan un segundo `/` y a veces `:free`, `:tee` o el prefijo `~` de los alias «latest».
const openRouterId = /^openrouter\/~?[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::[a-z0-9][a-z0-9._-]*)?$/i;

export const isOpenRouterModel = model => typeof model === 'string' && openRouterId.test(model) && model.length <= 160;

/**
 * Cliente que ejecuta un modelo: `claude-code/<modelo>` va a Claude Code; `openrouter/<proveedor>/<modelo>` va a
 * OpenCode con cualquier proveedor de OpenRouter (también anthropic/claude-* u openai/codex-*: es facturación por
 * API, no la suscripción de Claude o ChatGPT). Otro `proveedor/modelo` va a OpenCode salvo los nombres claude/codex,
 * que con proveedor directo usarían la cuenta de suscripción a través de un cliente que no es el suyo.
 * Devuelve null si el id no es ejecutable.
 */
export function executionRoute(model) {
  if (typeof model !== 'string' || model.length > 160) return null;
  if (isOpenRouterModel(model)) return { client: 'opencode', model };
  if (!singleSlash.test(model)) return null;
  if (model.startsWith('claude-code/')) return { client: 'claude-code', model };
  if (/(?:^|[/._-])(?:claude|codex)(?:$|[/._-]|\d)/i.test(model)) return null;
  return { client: 'opencode', model };
}

export const engineOf = model => executionRoute(model)?.client ?? null;

/**
 * Tokens que descuenta `budget.maxTokens`, igual en los dos motores: input + cache write + output + reasoning.
 * La lectura de caché no cuenta (se repite en cada turno y no es trabajo nuevo). `tokens` admite la forma de
 * OpenCode y la de Claude Code normalizada ({ input, output, reasoning?, cache: { read, write } }).
 * Devuelve null si el reporte no es medible.
 */
export function spentFromTokens(tokens) {
  if (!tokens || typeof tokens !== 'object') return null;
  const values = [tokens.input, tokens.output, tokens.reasoning, tokens.cache?.write];
  if (!values.some(Number.isFinite)) return null;
  let total = 0;
  for (const value of values) {
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    total += Math.max(0, Math.trunc(value));
  }
  return total;
}

// Orden de esfuerzo común: los de Claude Code (low…max) y los de OpenRouter/OpenCode (none, minimal, low…xhigh)
// conservan aquí su orden relativo. Una variante fuera de la lista (p. ej. `thinking`) no tiene rango: -1.
export const EFFORT_ORDER = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
export const variantRank = variant => EFFORT_ORDER.indexOf(variant);

// Esfuerzos de Claude Code (--effort). Copia pura de claude-code.CLAUDE_EFFORTS (una prueba exige que coincidan) para
// que model-plan.mjs y el escritorio no importen claude-code.mjs.
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
// Disparadores y arrastre del escalado de modelos (contrato y phantom.models.json).
export const ESCALATION_TRIGGERS = Object.freeze(['checks_exhausted', 'judge_rejected']);
export const ESCALATION_CARRY = Object.freeze(['patch', 'reset']);
