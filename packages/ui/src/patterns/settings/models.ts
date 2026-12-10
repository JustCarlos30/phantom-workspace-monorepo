/**
 * Modelo del configurador de modelos (sección «Modelos» de Ajustes): la forma de `phantom.models.json` que se
 * edita, el catálogo que se ofrece y las operaciones puras sobre el borrador. Sin React ni validadores: los
 * errores los da quien monta la ventana (`SettingsFacts.models.validate`), que repite las reglas del harness.
 * Estado: alpha.
 */

/* ---------- El archivo ---------- */

export type ModelLaneId = 'inspect' | 'direct' | 'coordinated' | 'live';

export interface ModelRef {
  /** Alias declarado en `models`. */
  model: string;
  variant?: string;
}

export interface ModelRates {
  inputPerMTok?: number;
  outputPerMTok?: number;
  cacheReadPerMTok?: number;
  cacheWritePerMTok?: number;
}

export interface ModelDeclaration {
  /** Id completo: `claude-code/sonnet`, `openrouter/google/gemini-3.1-flash-lite`. */
  id: string;
  /** Fuerza relativa: el judge nunca es más débil que el ejecutor y la escalera no baja. */
  tier: number;
  price?: ModelRates & { above?: ModelRates & { promptTokens: number } };
}

export interface ModelLadder {
  ladder: ModelRef[];
  /** Peldaño inicial por complejidad y riesgo: se conserva tal cual. */
  start?: {
    complexity?: { simple?: number; complex?: number };
    risk?: { low?: number; medium?: number; high?: number };
  };
}

export interface ModelJudge extends ModelRef {
  auto?: boolean | { minChangedLines?: number; minFiles?: number };
  budget?: { timeoutMs?: number; maxTurns?: number; maxTokens?: number };
  retryChildren?: boolean | { maxRounds?: number };
  cascade?: { first: ModelRef };
}

export interface ModelLane {
  executor?: ModelLadder;
  children?: ModelLadder;
  judge?: ModelJudge;
}

/** `phantom.models.json`. Lo que esta sección no edita (precios por id, escalado, perfiles) viaja intacto. */
export interface ModelsFile {
  version: 1;
  models: Record<string, ModelDeclaration>;
  prices?: Record<string, ModelRates & { above?: ModelRates & { promptTokens: number } }>;
  planner?: ModelRef;
  lanes?: Partial<Record<ModelLaneId, ModelLane>>;
  escalation?: { maxSteps?: number; on?: ('checks_exhausted' | 'judge_rejected')[]; roundsPerStep?: number; carry?: 'patch' | 'reset' };
  profiles?: { abstract: Record<string, unknown> };
}

export interface ModelIssue {
  /** Dónde, en notación del harness (`lanes.direct.judge.model`). Vacío: el archivo entero. */
  path: string;
  message: string;
  level: 'error' | 'warning';
}

/* ---------- Catálogo ---------- */

export interface CatalogModel {
  id: string;
  name: string;
  provider: 'claude' | 'openrouter';
  context?: number;
  output?: number;
  /** USD por millón de tokens. */
  price?: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
  reasoning: boolean;
  images: boolean;
  variants: string[];
}

/** Esfuerzos de Claude Code. */
export const CLAUDE_VARIANTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const CLAUDE_PREFIX = 'claude-code/';

/* ---------- Carriles ---------- */

export interface LaneSpec {
  id: ModelLaneId;
  label: string;
  description: string;
  /** Rol con escalera: el ejecutor, o los hijos en coordinado. */
  ladder: 'executor' | 'children' | null;
  /** Admite judge en cascada (barato primero). */
  cascade: boolean;
  /** Admite judge ligero automático. */
  auto: boolean;
  /** Admite rechazo dirigido (repetir solo los hijos señalados). */
  retry: boolean;
}

export const MODEL_LANES: readonly LaneSpec[] = [
  { id: 'inspect', label: 'Inspeccionar', description: 'Tareas de solo lectura: explorar y responder sin tocar archivos.', ladder: 'executor', cascade: false, auto: false, retry: false },
  { id: 'direct', label: 'Directo', description: 'Un cambio acotado con checks: un agente lo hace y un judge lo revisa.', ladder: 'executor', cascade: true, auto: true, retry: false },
  { id: 'coordinated', label: 'Coordinado', description: 'Cards con hijos: cada hijo hace una parte y un judge revisa el conjunto.', ladder: 'children', cascade: true, auto: false, retry: true },
  { id: 'live', label: 'En vivo', description: 'Iteración de diseño contra Storybook: solo lleva judge.', ladder: null, cascade: false, auto: false, retry: false },
];

/* ---------- Lo que la ventana guarda ---------- */

export interface CoordinatorEngineValue {
  provider: 'claude' | 'opencode';
  model: string;
}

export interface ModelsValues {
  /** El archivo del proyecto, o nulo si no existe (o no hay proyecto). */
  file: ModelsFile | null;
  /** Modelos de la propia app: la isla de Phantom y los títulos de sesión con OpenCode. */
  app: { coordinator: CoordinatorEngineValue; titleModel: string };
}

/** Lo que la ventana sabe del archivo y el catálogo y solo enseña. */
export interface ModelsFacts {
  /** Ruta de `phantom.models.json`, o nulo sin proyecto. */
  path: string | null;
  state: 'ready' | 'missing' | 'unreadable' | 'no-project';
  /** Por qué no se puede editar (ilegible) o qué pasó al guardar. */
  note?: string;
  catalog: readonly CatalogModel[];
  /** Por qué falta OpenRouter en el catálogo. */
  catalogNote?: string;
  /** Tope de contexto por sesión, en tokens. */
  contextCap: number;
  /** Errores y avisos del archivo. Sin función: no se valida (la demo). */
  validate?: (file: ModelsFile) => ModelIssue[];
  /** Errores que devolvió el último guardado. */
  saveIssues?: readonly ModelIssue[];
}

/* ---------- Operaciones puras ---------- */

/** Un archivo nuevo: los tres alias de Claude Code, planificador barato y directo con escalera y judge. */
export function starterModelsFile(): ModelsFile {
  return {
    version: 1,
    models: {
      haiku: { id: 'claude-code/haiku', tier: 1 },
      sonnet: { id: 'claude-code/sonnet', tier: 2 },
      opus: { id: 'claude-code/opus', tier: 3 },
    },
    planner: { model: 'haiku', variant: 'low' },
    lanes: {
      direct: {
        executor: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }] },
        judge: { model: 'sonnet', variant: 'low' },
      },
    },
  };
}

/** Variantes de un id: los esfuerzos de Claude Code o los del catálogo; vacío si el modelo no tiene. */
export function variantsFor(id: string | undefined, catalog: readonly CatalogModel[]): readonly string[] {
  if (!id) return [];
  if (id.startsWith(CLAUDE_PREFIX)) return CLAUDE_VARIANTS;
  return catalog.find((entry) => entry.id === id)?.variants ?? [];
}

/** Tier sugerido por precio de entrada (USD/MTok): barato 1, medio 2, caro 3. Claude: por su alias. */
export function suggestTier(entry: Pick<CatalogModel, 'id' | 'price'>): number {
  const alias = entry.id.startsWith(CLAUDE_PREFIX) ? entry.id.slice(CLAUDE_PREFIX.length) : null;
  if (alias) return { haiku: 1, sonnet: 2, opus: 3, fable: 4 }[alias] ?? 2;
  const input = entry.price?.input;
  if (input == null) return 2;
  return input < 0.5 ? 1 : input < 3 ? 2 : 3;
}

/** Alias libre para un id: la última parte, sin lo que no sea letra, número o guion. */
export function aliasFor(id: string, models: Record<string, ModelDeclaration>): string {
  const base = (id.split('/').at(-1) ?? id).replace(/:.*$/, '').replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'modelo';
  let alias = base;
  for (let n = 2; Object.hasOwn(models, alias); n++) alias = `${base}-${n}`;
  return alias;
}

/** El alias que ya declara este id, o uno nuevo con tier y precio del catálogo. Devuelve el archivo y el alias. */
export function declareModel(file: ModelsFile, entry: CatalogModel, tier = suggestTier(entry)): { file: ModelsFile; alias: string } {
  const known = Object.entries(file.models).find(([, value]) => value.id === entry.id)?.[0];
  if (known) return { file, alias: known };
  const alias = aliasFor(entry.id, file.models);
  const price = entry.price
    ? { inputPerMTok: entry.price.input, outputPerMTok: entry.price.output, ...(entry.price.cacheRead != null ? { cacheReadPerMTok: entry.price.cacheRead } : {}), ...(entry.price.cacheWrite != null ? { cacheWritePerMTok: entry.price.cacheWrite } : {}) }
    : undefined;
  return { file: { ...file, models: { ...file.models, [alias]: { id: entry.id, tier, ...(price ? { price } : {}) } } }, alias };
}

/** Los alias que usa algún rol: no se pueden quitar. */
export function usedAliases(file: ModelsFile): Set<string> {
  const used = new Set<string>();
  if (file.planner) used.add(file.planner.model);
  for (const lane of Object.values(file.lanes ?? {})) {
    for (const ladder of [lane?.executor, lane?.children]) for (const rung of ladder?.ladder ?? []) used.add(rung.model);
    if (lane?.judge) {
      used.add(lane.judge.model);
      if (lane.judge.cascade) used.add(lane.judge.cascade.first.model);
    }
  }
  const abstract = file.profiles?.abstract as { planner?: ModelRef; classifier?: ModelRef } | undefined;
  if (abstract?.planner?.model) used.add(abstract.planner.model);
  if (abstract?.classifier?.model) used.add(abstract.classifier.model);
  return used;
}

/** Cambia un carril; un carril vacío desaparece del archivo. */
export function setLane(file: ModelsFile, id: ModelLaneId, lane: ModelLane | undefined): ModelsFile {
  const lanes = { ...(file.lanes ?? {}) };
  const clean = lane && Object.fromEntries(Object.entries(lane).filter(([, value]) => value !== undefined));
  if (clean && Object.keys(clean).length) lanes[id] = clean as ModelLane;
  else delete lanes[id];
  return { ...file, lanes };
}

/** Una variante que el modelo nuevo no admite se quita; la que admite se conserva. */
export function withModel(ref: ModelRef | undefined, alias: string, file: ModelsFile, catalog: readonly CatalogModel[]): ModelRef {
  const variants = variantsFor(file.models[alias]?.id, catalog);
  const variant = ref?.variant && variants.includes(ref.variant) ? ref.variant : variants.includes('medium') ? 'medium' : undefined;
  return { model: alias, ...(variant ? { variant } : {}) };
}

const tokens = (value: number) => (value >= 1_000_000 ? `${+(value / 1_000_000).toFixed(1)}M` : `${Math.round(value / 1000)}k`);
const usd = (value: number) => `$${value < 1 ? +value.toFixed(3) : +value.toFixed(2)}`;

/** «1M ctx · $0.25 / $1.5 · razona · imágenes»: lo que se lee de un modelo en una línea. */
export function describeModel(entry: CatalogModel | undefined): string {
  if (!entry) return 'Fuera del catálogo';
  return [
    entry.context ? `${tokens(entry.context)} ctx` : entry.provider === 'claude' ? 'Claude Code' : null,
    entry.price ? `${usd(entry.price.input)} / ${usd(entry.price.output)} por MTok` : null,
    entry.reasoning ? 'razona' : null,
    entry.images ? 'imágenes' : null,
  ].filter(Boolean).join(' · ');
}

/** Precio declarado en el archivo, en una línea. */
export function describePrice(price: ModelDeclaration['price']): string {
  if (!price || price.inputPerMTok == null || price.outputPerMTok == null) return 'Sin precio';
  return `${usd(price.inputPerMTok)} / ${usd(price.outputPerMTok)} por MTok`;
}

/** Busca en el catálogo por id o nombre, sin tildes ni mayúsculas. */
export function searchCatalog(catalog: readonly CatalogModel[], query: string): CatalogModel[] {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return [...catalog];
  return catalog.filter((entry) => words.every((word) => fold(`${entry.id} ${entry.name}`).includes(word)));
}

/** Los avisos de una ruta y de lo que cuelga de ella. */
export const issuesAt = (issues: readonly ModelIssue[], prefix: string) =>
  issues.filter((issue) => issue.path === prefix || issue.path.startsWith(`${prefix}.`) || issue.path.startsWith(`${prefix}[`));

/** El tope en palabras: «140k tokens». */
export const capLabel = (cap: number) => `${tokens(cap)} tokens`;
