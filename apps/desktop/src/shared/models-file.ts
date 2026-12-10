/**
 * `phantom.models.json` visto desde la app: esquema (zod) y validación que repite las reglas del harness
 * (`packages/harness/src/model-routing.mjs`, `parseModelPlan`) sin importarlo: el main de Electron solo puede
 * importar contratos puros del harness (memoria `desktop.harness-not-in-electron-main`) y ese módulo arrastra la
 * política y el runtime. Si el harness cambia una regla, esta lista cambia con él; la prueba
 * `test/models-file.test.mjs` carga el archivo del repo y el ejemplo del harness y los acepta.
 *
 * Lo usan el configurador del renderer (errores en línea) y el main, que vuelve a validar antes de escribir: un
 * archivo con errores no se escribe nunca. Los avisos (`level: 'warning'`) no bloquean el guardado.
 */
import { z } from 'zod';

/** Esfuerzos de Claude Code (`CLAUDE_EFFORTS` del harness). */
export const CLAUDE_VARIANTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export const MODEL_LANES = ['inspect', 'direct', 'coordinated', 'live'] as const;
export type ModelLane = (typeof MODEL_LANES)[number];
const LANE_ROLES: Record<ModelLane, readonly string[]> = { inspect: ['executor', 'judge'], direct: ['executor', 'judge'], coordinated: ['children', 'judge'], live: ['judge'] };
const ESCALATION_TRIGGERS = ['checks_exhausted', 'judge_rejected'] as const;
const ESCALATION_CARRY = ['patch', 'reset'] as const;
export const CLAUDE_PREFIX = 'claude-code/';
export const OPENROUTER_PREFIX = 'openrouter/';

/** Cliente que ejecuta un id: `claude-code/<modelo>` va a Claude Code; OpenRouter y el resto de `proveedor/modelo`, a OpenCode. */
export type ModelClient = 'claude-code' | 'opencode';
/*
 * La misma regla que `executionRoute` de packages/harness/src/engine-rules.mjs (la app no puede importar ese módulo:
 * test/architecture.test.mjs fija qué partes del harness carga). `test/models-file.test.mjs` compara las dos.
 */
const SINGLE_SLASH = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;
const OPENROUTER_ID = /^openrouter\/~?[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::[a-z0-9][a-z0-9._-]*)?$/i;
export function modelClient(id: unknown): ModelClient | null {
  if (typeof id !== 'string' || id.length > 160) return null;
  // OpenRouter factura por API: también sus modelos de Anthropic u OpenAI van por OpenCode.
  if (OPENROUTER_ID.test(id)) return 'opencode';
  if (!SINGLE_SLASH.test(id)) return null;
  if (id.startsWith(CLAUDE_PREFIX)) return 'claude-code';
  // Claude y Codex con proveedor directo usarían la suscripción fuera de su cliente: no se ejecutan por OpenCode.
  if (/(?:^|[/._-])(?:claude|codex)(?:$|[/._-]|\d)/i.test(id)) return null;
  return 'opencode';
}
/** Por qué un id no se puede usar, en palabras; nulo si vale. */
export function modelIdProblem(id: string): string | null {
  if (modelClient(id)) return null;
  if (SINGLE_SLASH.test(id) && !id.startsWith(CLAUDE_PREFIX)) return 'Claude y Codex con proveedor directo no se ejecutan por OpenCode: usa claude-code/<modelo> u openrouter/<autor>/<modelo>';
  return 'Se espera proveedor/modelo (claude-code/<modelo> u openrouter/<autor>/<modelo>)';
}

const finite = z.number({ error: 'Se requiere un número' }).finite().min(0, 'Debe ser 0 o más');
const int = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.number({ error: 'Se requiere un número entero' }).int('Se requiere un número entero').min(min, `Mínimo ${min}`).max(max, `Máximo ${max}`);
const ratesShape = { inputPerMTok: finite.optional(), outputPerMTok: finite.optional(), cacheReadPerMTok: finite.optional(), cacheWritePerMTok: finite.optional() };
const required = (value: { inputPerMTok?: number; outputPerMTok?: number }, ctx: z.RefinementCtx) => {
  for (const key of ['inputPerMTok', 'outputPerMTok'] as const) if (value[key] === undefined) ctx.addIssue({ code: 'custom', path: [key], message: 'Es obligatorio' });
};
const above = z.strictObject({ promptTokens: int(1), ...ratesShape }).superRefine(required);
const price = z.strictObject({ ...ratesShape, above: above.optional() });
const fullPrice = price.superRefine(required);
const ref = z.strictObject({ model: z.string({ error: 'Elige un modelo' }), variant: z.string().min(1, 'La variante no puede ir vacía').optional() });
export type ModelRef = z.infer<typeof ref>;
const ladder = z.strictObject({
  ladder: z.array(ref).min(1, 'La escalera necesita al menos un peldaño'),
  start: z.strictObject({
    complexity: z.strictObject({ simple: int(0).optional(), complex: int(0).optional() }).optional(),
    risk: z.strictObject({ low: int(0).optional(), medium: int(0).optional(), high: int(0).optional() }).optional(),
  }).optional(),
});
const budget = z.strictObject({ timeoutMs: int(1, 900000).optional(), maxTurns: int(1, 50).optional(), maxTokens: int(1, 100000000).optional() });
const judge = ref.extend({
  auto: z.union([z.boolean(), z.strictObject({ minChangedLines: int(1, 100000).optional(), minFiles: int(1, 100000).optional() })]).optional(),
  budget: budget.optional(),
  retryChildren: z.union([z.boolean(), z.strictObject({ maxRounds: int(1, 2).optional() })]).optional(),
  cascade: z.strictObject({ first: ref }).optional(),
});
const lane = z.strictObject({ executor: ladder.optional(), children: ladder.optional(), judge: judge.optional() });
const plannerWithBudget = ref.extend({ budget: z.strictObject({ maxTokens: int(1, 400000), maxTurns: int(1, 50).optional(), timeoutMs: int(1, 900000).optional() }).optional() });
const classifier = ref.extend({
  enabled: z.boolean().optional(),
  threshold: z.number().gt(0, 'Debe ser mayor que 0').max(1, 'Máximo 1').optional(),
  budget: z.strictObject({ timeoutMs: int(1, 300000).optional(), maxTurns: int(1, 12).optional(), maxTokens: int(1, 200000).optional() }).optional(),
});
const profiles = z.strictObject({
  abstract: z.strictObject({
    planner: plannerWithBudget.optional(),
    // Señales y peldaño inicial no se editan aquí: se conservan y el harness los valida al cargar.
    start: z.strictObject({ inspect: int(0).optional(), direct: int(0).optional(), coordinated: int(0).optional() }).optional(),
    signals: z.record(z.string(), z.unknown()).optional(),
    classifier: classifier.optional(),
  }),
});

export const modelsFileSchema = z.strictObject({
  version: z.literal(1, { error: 'Solo se admite la versión 1' }),
  models: z.record(z.string().min(1), z.strictObject({ id: z.string(), tier: int(1), price: price.optional() })),
  prices: z.record(z.string().min(1), fullPrice).optional(),
  planner: ref.optional(),
  lanes: z.strictObject({ inspect: lane.optional(), direct: lane.optional(), coordinated: lane.optional(), live: lane.optional() }).optional(),
  escalation: z.strictObject({
    maxSteps: int(0, 2).optional(),
    on: z.array(z.enum(ESCALATION_TRIGGERS)).optional(),
    roundsPerStep: int(1, 2).optional(),
    carry: z.enum(ESCALATION_CARRY).optional(),
  }).optional(),
  profiles: profiles.optional(),
});
export type ModelsFile = z.infer<typeof modelsFileSchema>;

export interface ModelIssue {
  /** Dónde, con la notación del harness: `lanes.direct.judge.cascade.first.model`. Vacío: el archivo entero. */
  path: string;
  message: string;
  /** `error` impide guardar; `warning` se enseña y no lo impide. */
  level: 'error' | 'warning';
}

const pathText = (path: readonly PropertyKey[]) => path.reduce<string>((text, key) => typeof key === 'number' ? `${text}[${key}]` : text ? `${text}.${String(key)}` : String(key), '');

/** Errores y avisos de un documento ya parseado. Sin errores, el harness lo carga (salvo los avisos). */
export function validateModelsFile(raw: unknown): ModelIssue[] {
  const parsed = modelsFileSchema.safeParse(raw, { error: z.locales.es().localeError });
  if (!parsed.success) return parsed.error.issues.map(issue => ({ path: pathText(issue.path), message: issue.message, level: 'error' }));
  const file = parsed.data, issues: ModelIssue[] = [];
  const error = (path: string, message: string) => issues.push({ path, message, level: 'error' });
  const warn = (path: string, message: string) => issues.push({ path, message, level: 'warning' });
  const models = file.models;
  if (!Object.keys(models).length) error('models', 'Declara al menos un modelo');
  for (const [alias, entry] of Object.entries(models)) {
    const problem = modelIdProblem(entry.id);
    if (problem) error(`models.${alias}.id`, problem);
  }
  const tier = (alias: string) => models[alias]?.tier ?? 0;
  const checkRef = (value: ModelRef, where: string): boolean => {
    if (!Object.hasOwn(models, value.model)) { error(`${where}.model`, `«${value.model}» no está declarado en Modelos`); return false; }
    const id = models[value.model]!.id;
    if (value.variant !== undefined && id.startsWith(CLAUDE_PREFIX) && !(CLAUDE_VARIANTS as readonly string[]).includes(value.variant)) error(`${where}.variant`, `Para ${id} la variante debe ser ${CLAUDE_VARIANTS.join(', ')}`);
    return true;
  };
  if (file.planner) checkRef(file.planner, 'planner');
  for (const name of MODEL_LANES) {
    const spec = file.lanes?.[name];
    if (!spec) continue;
    for (const role of Object.keys(spec)) if (!LANE_ROLES[name].includes(role)) error(`lanes.${name}.${role}`, `${name} no admite ${role}; admite ${LANE_ROLES[name].join(' y ')}`);
    let strongest = 0;
    for (const role of ['executor', 'children'] as const) {
      const value = spec[role];
      if (!value || !LANE_ROLES[name].includes(role)) continue;
      const where = `lanes.${name}.${role}`;
      const known = value.ladder.map((rung, index) => checkRef(rung, `${where}.ladder[${index}]`));
      if (known.every(Boolean)) {
        const client = modelClient(models[value.ladder[0]!.model]!.id);
        value.ladder.forEach((rung, index) => {
          const entry = models[rung.model]!;
          if (modelClient(entry.id) !== client) error(`${where}.ladder[${index}].model`, 'Todos los peldaños deben usar el mismo cliente que el primero: el escalado ocurre dentro de la misma sesión');
          if (index && entry.tier < tier(value.ladder[index - 1]!.model)) error(`${where}.ladder[${index}].model`, `El tier (${entry.tier}) no puede bajar respecto al peldaño anterior`);
          strongest = Math.max(strongest, entry.tier);
        });
      }
      for (const group of ['complexity', 'risk'] as const) {
        for (const [key, index] of Object.entries(value.start?.[group] ?? {})) {
          if (index !== undefined && index > value.ladder.length - 1) error(`${where}.start.${group}.${key}`, `Apunta al peldaño ${index + 1}, que no existe`);
        }
      }
    }
    const value = spec.judge;
    if (!value) continue;
    const where = `lanes.${name}.judge`;
    const known = checkRef(value, where);
    if (value.cascade) {
      if (name !== 'direct' && name !== 'coordinated') error(`${where}.cascade`, 'La cascada solo se aplica en directo y coordinado');
      if (checkRef(value.cascade.first, `${where}.cascade.first`) && known && tier(value.cascade.first.model) > tier(value.model)) {
        error(`${where}.cascade.first.model`, `El judge barato (tier ${tier(value.cascade.first.model)}) no puede ser más fuerte que el del carril (tier ${tier(value.model)})`);
      }
    }
    if (value.auto !== undefined && value.auto !== false && name !== 'direct') error(`${where}.auto`, 'El judge automático solo se aplica en directo');
    if (value.retryChildren !== undefined && name !== 'coordinated') error(`${where}.retryChildren`, 'El rechazo dirigido solo se aplica en coordinado');
    // El harness eleva un judge del archivo más débil que el ejecutor: no es error, pero conviene saberlo.
    if (known && strongest && tier(value.model) < strongest) warn(`${where}.model`, `El judge (tier ${tier(value.model)}) es más débil que el peldaño más fuerte (tier ${strongest}): el harness lo eleva al modelo del ejecutor cuando haga falta.`);
  }
  const on = file.escalation?.on;
  if (on && new Set(on).size !== on.length) error('escalation.on', 'No repitas disparadores');
  const abstract = file.profiles?.abstract;
  if (abstract?.planner) checkRef(abstract.planner, 'profiles.abstract.planner');
  if (abstract?.classifier) checkRef(abstract.classifier, 'profiles.abstract.classifier');
  for (const [laneName, index] of Object.entries(abstract?.start ?? {})) {
    const role = laneName === 'coordinated' ? 'children' : 'executor';
    const steps = file.lanes?.[laneName as ModelLane]?.[role]?.ladder;
    if (!steps) error(`profiles.abstract.start.${laneName}`, `Requiere lanes.${laneName}.${role} con escalera`);
    else if (index !== undefined && index > steps.length - 1) error(`profiles.abstract.start.${laneName}`, `Apunta al peldaño ${index + 1}, que no existe`);
  }
  return issues;
}
