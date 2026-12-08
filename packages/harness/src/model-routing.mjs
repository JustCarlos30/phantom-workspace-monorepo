import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { executionRoute } from './quota-controller.mjs';
import { engineDenial } from './policy.mjs';
import { TASK_LANES } from './task-vocabulary.mjs';
import { CLAUDE_EFFORTS } from './claude-code.mjs';
import { ESCALATION_TRIGGERS, ESCALATION_CARRY } from './contract-schema.mjs';

// Esquema, carga y resolución de phantom.models.json. Solo funciones puras salvo loadModelPlan;
// no conoce los valores por defecto actuales: sin entrada devuelve model: null y el llamador los conserva.

// Única fuente: los esfuerzos de Claude Code y los valores de escalation que valida el esquema del contrato.
export const VARIANTS = CLAUDE_EFFORTS;
export { ESCALATION_TRIGGERS, ESCALATION_CARRY };
const COMPLEXITIES = ['simple', 'complex'];
const RISKS = ['low', 'medium', 'high'];
const PRICE_FIELDS = ['inputPerMTok', 'outputPerMTok', 'cacheReadPerMTok', 'cacheWritePerMTok'];
// Tramo opcional por tamaño de prompt (p. ej. Haiku 5.5 por encima de 100k tokens). Solo datos: pricing.mjs aún no lo aplica.
const ABOVE_FIELDS = ['promptTokens', ...PRICE_FIELDS];
const LANE_ROLES = { inspect: ['executor', 'judge'], direct: ['executor', 'judge'], coordinated: ['children', 'judge'], live: ['judge'] };
const LADDER_ROLES = ['executor', 'children'];
const DEFAULT_ESCALATION = { maxSteps: 0, on: [...ESCALATION_TRIGGERS], roundsPerStep: 1, carry: 'patch' };
// Judge ligero (lanes.direct.judge.auto): presupuesto por defecto si el archivo no declara budget. Topes = los de judge.budget del contrato.
export const LIGHT_JUDGE_BUDGET = Object.freeze({ timeoutMs: 120000, maxTurns: 6, maxTokens: 40000 });
// Judge ligero proporcional (lanes.direct.judge.auto como objeto): corre solo si el parche verificado alcanza
// alguno de los umbrales; por debajo se omite y queda registrado. Valores por defecto de las claves omitidas.
export const LIGHT_JUDGE_THRESHOLD = Object.freeze({ minChangedLines: 20, minFiles: 3 });
// Rechazo dirigido en coordinated (lanes.coordinated.judge.retryChildren): rondas por defecto y tope.
export const RETRY_CHILDREN_DEFAULT = 1, RETRY_CHILDREN_MAX = 2;
const JUDGE_BUDGET_LIMITS = { timeoutMs: 900000, maxTurns: 50, maxTokens: 100000000 };
// Perfil de tarea (profiles.abstract): solo existe el perfil abstract; spec es el comportamiento de siempre.
export const TASK_PROFILES = Object.freeze(['abstract', 'spec']);
export const PROFILE_VIAS = Object.freeze(['declared', 'signals', 'classifier', 'default']);
// Clasificador barato (profiles.abstract.classifier): umbral y presupuesto por defecto y topes del presupuesto.
export const PROFILE_CLASSIFIER_THRESHOLD = 0.4;
export const PROFILE_CLASSIFIER_BUDGET = Object.freeze({ timeoutMs: 120000, maxTurns: 3, maxTokens: 20000 });
// Presupuesto del planificador abstract (profiles.abstract.planner.budget).
const PLANNER_BUDGET_LIMITS = { maxTokens: 400000, maxTurns: 50, timeoutMs: 900000 };
const CLASSIFIER_BUDGET_LIMITS = { timeoutMs: 300000, maxTurns: 12, maxTokens: 200000 };
const PROFILE_START_LANES = { inspect: 'executor', direct: 'executor', coordinated: 'children' };

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const fail = (where, message) => { throw new Error(`models_invalid: ${where}: ${message}`); };
const object = (value, where, allowed) => {
  if (!record(value)) fail(where, 'se requiere un objeto');
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${where}.${key}`, 'clave desconocida');
  return value;
};
const integer = (value, where, min, max = Infinity) => {
  if (!Number.isInteger(value) || value < min || value > max) fail(where, `se requiere un entero${max === Infinity ? ` >= ${min}` : ` entre ${min} y ${max}`}`);
  return value;
};

function parsePrice(value, where, required = false) {
  object(value, where, [...PRICE_FIELDS, 'above']);
  for (const [key, number] of Object.entries(value)) {
    if (key === 'above') continue;
    if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) fail(`${where}.${key}`, 'se requiere un número finito >= 0');
  }
  if (required) for (const key of ['inputPerMTok', 'outputPerMTok']) if (!Object.hasOwn(value, key)) fail(`${where}.${key}`, 'es obligatorio');
  if (value.above === undefined) return { ...value };
  const above = object(value.above, `${where}.above`, ABOVE_FIELDS);
  integer(above.promptTokens, `${where}.above.promptTokens`, 1);
  const { promptTokens, ...rates } = above;
  return { ...value, above: { promptTokens, ...parsePrice(rates, `${where}.above`, true) } };
}

function parseVariant(variant, id, where) {
  if (variant === undefined) return undefined;
  if (typeof variant !== 'string' || !variant) fail(where, 'se requiere una cadena no vacía');
  if (id.startsWith('claude-code/') && !VARIANTS.includes(variant)) fail(where, `para ${id} debe ser ${VARIANTS.join('|')}`);
  return variant;
}

function parseRef(value, models, where, allowed = ['model', 'variant']) {
  object(value, where, allowed);
  if (typeof value.model !== 'string' || !Object.hasOwn(models, value.model)) fail(`${where}.model`, `referencia a un modelo que no existe en models (${JSON.stringify(value.model)})`);
  const variant = parseVariant(value.variant, models[value.model].id, `${where}.variant`);
  return { model: value.model, ...(variant === undefined ? {} : { variant }) };
}

function parseLadder(value, models, where) {
  object(value, where, ['ladder', 'start']);
  if (!Array.isArray(value.ladder) || !value.ladder.length) fail(`${where}.ladder`, 'se requiere un array no vacío de peldaños');
  const ladder = value.ladder.map((rung, index) => parseRef(rung, models, `${where}.ladder[${index}]`));
  const client = executionRoute(models[ladder[0].model].id).client;
  ladder.forEach((rung, index) => {
    const { id, tier } = models[rung.model];
    if (executionRoute(id).client !== client) fail(`${where}.ladder[${index}].model`, `${id} usa otro cliente que ${models[ladder[0].model].id}; el escalado ocurre dentro de la misma sesión`);
    if (index && tier < models[ladder[index - 1].model].tier) fail(`${where}.ladder[${index}].model`, `el tier (${tier}) decrece respecto al peldaño anterior`);
  });
  let start;
  if (value.start !== undefined) {
    object(value.start, `${where}.start`, ['complexity', 'risk']);
    start = {};
    for (const [group, values] of [['complexity', COMPLEXITIES], ['risk', RISKS]]) {
      if (value.start[group] === undefined) continue;
      object(value.start[group], `${where}.start.${group}`, values);
      start[group] = {};
      for (const [key, index] of Object.entries(value.start[group])) {
        integer(index, `${where}.start.${group}.${key}`, 0, ladder.length - 1);
        start[group][key] = index;
      }
    }
  }
  return { ladder, ...(start ? { start } : {}) };
}

// Judge de un carril: modelo y variante, más `auto` (judge ligero solo en direct: booleano o umbral de tamaño),
// su `budget` opcional, `retryChildren` (rechazo dirigido, solo en coordinated) y `cascade` (judge barato primero).
function parseJudge(value, models, where, lane) {
  object(value, where, ['model', 'variant', 'auto', 'budget', 'retryChildren', 'cascade']);
  const { auto, budget, retryChildren, cascade, ...ref } = value;
  const judge = parseRef(ref, models, where);
  if (cascade !== undefined) {
    // Judge en cascada: `first` (barato) corre antes; solo su aprobación puede evitar el judge del carril.
    if (!['direct', 'coordinated'].includes(lane)) fail(`${where}.cascade`, 'la cascada solo se aplica en direct y coordinated');
    object(cascade, `${where}.cascade`, ['first']);
    const first = parseRef(cascade.first, models, `${where}.cascade.first`);
    if (models[first.model].tier > models[judge.model].tier) fail(`${where}.cascade.first.model`, `el judge barato (tier ${models[first.model].tier}) no puede ser más fuerte que el judge del carril (tier ${models[judge.model].tier})`);
    judge.cascade = { first };
  }
  if (auto !== undefined) {
    if (typeof auto !== 'boolean' && !record(auto)) fail(`${where}.auto`, 'se requiere un booleano o un objeto { minChangedLines, minFiles }');
    if (auto !== false && lane !== 'direct') fail(`${where}.auto`, 'el judge automático solo se aplica en direct; inspect, coordinated y live aún no lo usan');
    if (typeof auto === 'boolean') judge.auto = auto;
    else {
      object(auto, `${where}.auto`, Object.keys(LIGHT_JUDGE_THRESHOLD));
      judge.auto = {};
      for (const [key, fallback] of Object.entries(LIGHT_JUDGE_THRESHOLD)) judge.auto[key] = auto[key] === undefined ? fallback : integer(auto[key], `${where}.auto.${key}`, 1, 100000);
    }
  }
  if (retryChildren !== undefined) {
    if (lane !== 'coordinated') fail(`${where}.retryChildren`, 'el rechazo dirigido solo se aplica en coordinated');
    if (typeof retryChildren === 'boolean') { if (retryChildren) judge.retryChildren = { maxRounds: RETRY_CHILDREN_DEFAULT }; }
    else {
      object(retryChildren, `${where}.retryChildren`, ['maxRounds']);
      judge.retryChildren = { maxRounds: retryChildren.maxRounds === undefined ? RETRY_CHILDREN_DEFAULT : integer(retryChildren.maxRounds, `${where}.retryChildren.maxRounds`, 1, RETRY_CHILDREN_MAX) };
    }
  }
  if (budget !== undefined) {
    object(budget, `${where}.budget`, Object.keys(JUDGE_BUDGET_LIMITS));
    judge.budget = {};
    for (const [key, max] of Object.entries(JUDGE_BUDGET_LIMITS)) if (budget[key] !== undefined) judge.budget[key] = integer(budget[key], `${where}.budget.${key}`, 1, max);
  }
  return judge;
}

// profiles.abstract: planificador capaz, peldaño inicial por carril, señales deterministas y clasificador barato.
// Se valida después de lanes porque `start` indexa la escalera del carril.
function parseProfiles(value, models, lanes) {
  object(value, 'profiles', ['abstract']);
  const where = 'profiles.abstract', raw = object(value.abstract, where, ['planner', 'start', 'signals', 'classifier']);
  const abstract = {};
  if (raw.planner !== undefined) {
    const { budget, ...ref } = record(raw.planner) ? raw.planner : {};
    abstract.planner = parseRef(record(raw.planner) ? ref : raw.planner, models, `${where}.planner`);
    if (budget !== undefined) {
      object(budget, `${where}.planner.budget`, Object.keys(PLANNER_BUDGET_LIMITS));
      abstract.planner.budget = {};
      for (const [key, max] of Object.entries(PLANNER_BUDGET_LIMITS)) if (budget[key] !== undefined) abstract.planner.budget[key] = integer(budget[key], `${where}.planner.budget.${key}`, 1, max);
      if (abstract.planner.budget.maxTokens === undefined) fail(`${where}.planner.budget.maxTokens`, 'es obligatorio si se declara budget');
    }
  }
  if (raw.start !== undefined) {
    object(raw.start, `${where}.start`, Object.keys(PROFILE_START_LANES));
    abstract.start = {};
    for (const [lane, index] of Object.entries(raw.start)) {
      const ladder = lanes[lane]?.[PROFILE_START_LANES[lane]]?.ladder;
      if (!ladder) fail(`${where}.start.${lane}`, `requiere lanes.${lane}.${PROFILE_START_LANES[lane]} con escalera`);
      abstract.start[lane] = integer(index, `${where}.start.${lane}`, 0, ladder.length - 1);
    }
  }
  if (raw.signals !== undefined) {
    const signals = object(raw.signals, `${where}.signals`, ['scope', 'genericChecks', 'breadth']);
    const strings = (items, at, max) => {
      if (!Array.isArray(items) || !items.length || items.length > max || items.some(item => typeof item !== 'string' || !item.trim() || item.includes('\0'))) fail(at, `se requiere un array de 1 a ${max} cadenas no vacías`);
      if (new Set(items).size !== items.length) fail(at, 'no admite duplicados');
      return [...items];
    };
    abstract.signals = { scope: strings(signals.scope, `${where}.signals.scope`, 64), genericChecks: [] };
    if (signals.genericChecks !== undefined) {
      if (!Array.isArray(signals.genericChecks) || signals.genericChecks.length > 64) fail(`${where}.signals.genericChecks`, 'se requiere un array de hasta 64 argv');
      abstract.signals.genericChecks = signals.genericChecks.map((argv, index) => strings(argv, `${where}.signals.genericChecks[${index}]`, 64));
    }
    // Amplitud (aditiva): sin `breadth` la señal de UI sin criterios decide abstract como siempre.
    if (signals.breadth !== undefined) {
      const breadth = object(signals.breadth, `${where}.signals.breadth`, ['maxFiles', 'maxDirs']);
      abstract.signals.breadth = { maxFiles: breadth.maxFiles === undefined ? 4 : integer(breadth.maxFiles, `${where}.signals.breadth.maxFiles`, 1, 1000),
        maxDirs: breadth.maxDirs === undefined ? 1 : integer(breadth.maxDirs, `${where}.signals.breadth.maxDirs`, 1, 1000) };
    }
  }
  if (raw.classifier !== undefined) {
    const c = object(raw.classifier, `${where}.classifier`, ['enabled', 'model', 'variant', 'threshold', 'budget']);
    const { enabled, threshold, budget, ...ref } = c;
    if (enabled !== undefined && typeof enabled !== 'boolean') fail(`${where}.classifier.enabled`, 'se requiere un booleano');
    if (threshold !== undefined && (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0 || threshold > 1)) fail(`${where}.classifier.threshold`, 'se requiere un número > 0 y <= 1');
    const classifier = { ...parseRef(ref, models, `${where}.classifier`), enabled: enabled !== false, threshold: threshold ?? PROFILE_CLASSIFIER_THRESHOLD, budget: { ...PROFILE_CLASSIFIER_BUDGET } };
    if (budget !== undefined) {
      object(budget, `${where}.classifier.budget`, Object.keys(CLASSIFIER_BUDGET_LIMITS));
      for (const [key, max] of Object.entries(CLASSIFIER_BUDGET_LIMITS)) if (budget[key] !== undefined) classifier.budget[key] = integer(budget[key], `${where}.classifier.budget.${key}`, 1, max);
    }
    abstract.classifier = classifier;
  }
  return { abstract };
}

/** Valida un documento ya parseado y devuelve el plan normalizado; lanza models_invalid: <clave>: <motivo>. */
export function parseModelPlan(raw, { policy } = {}) {
  object(raw, 'phantom.models.json', ['version', 'models', 'prices', 'planner', 'lanes', 'escalation', 'profiles']);
  if (raw.version !== 1) fail('version', 'solo se admite 1');
  if (!record(raw.models) || !Object.keys(raw.models).length) fail('models', 'se requiere un objeto con al menos un modelo');
  const models = {};
  for (const [key, entry] of Object.entries(raw.models)) {
    const where = `models.${key}`;
    object(entry, where, ['id', 'tier', 'price']);
    if (!executionRoute(entry.id)) fail(`${where}.id`, `id de modelo inválido o no ejecutable (${JSON.stringify(entry.id)}); se espera cliente/modelo`);
    models[key] = { id: entry.id, tier: integer(entry.tier, `${where}.tier`, 1), price: entry.price === undefined ? {} : parsePrice(entry.price, `${where}.price`) };
  }
  const prices = {};
  if (raw.prices !== undefined) {
    if (!record(raw.prices)) fail('prices', 'se requiere un objeto');
    for (const [id, price] of Object.entries(raw.prices)) prices[id] = parsePrice(price, `prices.${id}`, true);
  }
  const plan = { version: 1, models, prices, planner: null, lanes: {}, escalation: { ...DEFAULT_ESCALATION, on: [...DEFAULT_ESCALATION.on] } };
  if (raw.planner !== undefined) plan.planner = parseRef(raw.planner, models, 'planner');
  if (raw.lanes !== undefined) {
    object(raw.lanes, 'lanes', TASK_LANES);
    for (const [lane, spec] of Object.entries(raw.lanes)) {
      object(spec, `lanes.${lane}`, LANE_ROLES[lane]);
      plan.lanes[lane] = {};
      for (const [role, value] of Object.entries(spec)) {
        const where = `lanes.${lane}.${role}`;
        plan.lanes[lane][role] = LADDER_ROLES.includes(role) ? parseLadder(value, models, where) : parseJudge(value, models, where, lane);
      }
    }
  }
  if (raw.escalation !== undefined) {
    const e = object(raw.escalation, 'escalation', ['maxSteps', 'on', 'roundsPerStep', 'carry']);
    if (e.maxSteps !== undefined) plan.escalation.maxSteps = integer(e.maxSteps, 'escalation.maxSteps', 0, 2);
    if (e.roundsPerStep !== undefined) plan.escalation.roundsPerStep = integer(e.roundsPerStep, 'escalation.roundsPerStep', 1, 2);
    if (e.on !== undefined) {
      if (!Array.isArray(e.on) || e.on.some(item => !ESCALATION_TRIGGERS.includes(item)) || new Set(e.on).size !== e.on.length) fail('escalation.on', `se requiere un subconjunto sin repetir de ${ESCALATION_TRIGGERS.join('|')}`);
      plan.escalation.on = [...e.on];
    }
    if (e.carry !== undefined) {
      if (!ESCALATION_CARRY.includes(e.carry)) fail('escalation.carry', `debe ser ${ESCALATION_CARRY.join('|')}`);
      plan.escalation.carry = e.carry;
    }
  }
  // Sin `profiles` el plan no lleva la clave: los planes (y contratos) de hoy no cambian.
  if (raw.profiles !== undefined) plan.profiles = parseProfiles(raw.profiles, models, plan.lanes);
  if (policy) {
    for (const [where, key] of usedModels(plan)) {
      const denial = engineDenial(policy, [models[key].id], where);
      if (denial) fail(where, denial);
    }
  }
  return plan;
}

// [dónde, clave de modelo] de cada referencia usada por planner y carriles.
function usedModels(plan) {
  const used = [];
  if (plan.planner) used.push(['planner.model', plan.planner.model]);
  const abstract = plan.profiles?.abstract;
  if (abstract?.planner) used.push(['profiles.abstract.planner.model', abstract.planner.model]);
  if (abstract?.classifier?.enabled) used.push(['profiles.abstract.classifier.model', abstract.classifier.model]);
  for (const [lane, roles] of Object.entries(plan.lanes)) {
    for (const [role, value] of Object.entries(roles)) {
      if (value.ladder) value.ladder.forEach((rung, index) => used.push([`lanes.${lane}.${role}.ladder[${index}].model`, rung.model]));
      else {
        used.push([`lanes.${lane}.${role}.model`, value.model]);
        if (value.cascade) used.push([`lanes.${lane}.${role}.cascade.first.model`, value.cascade.first.model]);
      }
    }
  }
  return used;
}

/** Lee <root>/phantom.models.json (o `path`). Sin archivo por defecto devuelve null; una ruta explícita ausente o un archivo inválido lanzan. */
export async function loadModelPlan(root, { policy, path: file } = {}) {
  const target = file ?? path.join(root, 'phantom.models.json');
  let text;
  try { text = await readFile(target, 'utf8'); }
  catch (error) {
    if ((error.code === 'ENOENT' || error.code === 'ENOTDIR') && file === undefined) return null;
    throw new Error(`models_invalid: ${error.message}`);
  }
  let raw;
  try { raw = JSON.parse(text); }
  catch (error) { throw new Error(`models_invalid: JSON ilegible en ${target}: ${error.message}`); }
  return parseModelPlan(raw, { policy });
}

/** Tier declarado para un id completo de modelo (el mayor si varias claves comparten id) o null. */
export const modelTier = (plan, id) => {
  const tiers = Object.values(plan?.models ?? {}).filter(model => model.id === id).map(model => model.tier);
  return tiers.length ? Math.max(...tiers) : null;
};
const tierOf = modelTier;
const single = (id, variant, tier, source) => ({ model: id, variant: variant ?? null, tier, ladder: [{ model: id, variant: variant ?? null, tier }], rung: 0, source });
const none = source => ({ model: null, variant: null, tier: null, ladder: [], rung: 0, source });

/**
 * Resuelve modelo y variante de un rol. `rung` es el índice del peldaño inicial en la escalera completa del
 * archivo y `ladder` la escalera desde ese peldaño hacia arriba (ladder[0] es el modelo actual).
 * Devuelve source 'default' con model: null cuando no hay nada declarado: el llamador conserva su comportamiento.
 */
export function resolveRole({ plan = null, lane, role, complexity, risk, profile, cli = {} } = {}) {
  if (!['planner', 'executor', 'children', 'judge'].includes(role)) throw new Error(`models_invalid: role desconocido: ${role}`);
  if (role !== 'planner' && !TASK_LANES.includes(lane)) throw new Error(`models_invalid: lane desconocido: ${lane}`);
  const fixed = { planner: [cli.plannerModel, cli.plannerVariant], judge: [cli.judgeModel, cli.judgeVariant], executor: [cli.model, cli.variant], children: [cli.model, cli.variant] }[role];
  const [cliModel, cliVariant] = fixed;
  // Perfil abstract: el planificador (el que decide) sale de profiles.abstract.planner si está declarado.
  const abstract = profile === 'abstract' ? plan?.profiles?.abstract : undefined;
  const entry = role === 'planner' ? abstract?.planner ?? plan?.planner : plan?.lanes?.[lane]?.[role];
  if (cliModel !== undefined && cliModel !== null) return single(cliModel, cliVariant, tierOf(plan, cliModel), 'cli');
  if (!entry) return cliVariant ? { ...none('cli'), variant: cliVariant } : none('default');
  if (!entry.ladder) {
    const model = plan.models[entry.model];
    const variant = cliVariant ?? entry.variant;
    return single(model.id, variant, model.tier, cliVariant ? 'cli' : 'models-file');
  }
  const pick = (group, key) => entry.start?.[group]?.[key] ?? 0;
  // profiles.abstract.start.<carril> solo sube, igual que start.risk; el ejemplo no lo activa.
  const rung = Math.max(pick('complexity', complexity), pick('risk', risk), abstract?.start?.[lane] ?? 0);
  const resolved = entry.ladder.slice(rung).map(step => ({ model: plan.models[step.model].id, variant: step.variant ?? null, tier: plan.models[step.model].tier }));
  if (cliVariant) {
    // Solo variante por CLI: se conserva el modelo del archivo y se desactiva la escalera.
    return single(resolved[0].model, cliVariant, resolved[0].tier, 'cli');
  }
  return { ...resolved[0], ladder: resolved, rung, source: 'models-file' };
}

/**
 * "El judge nunca es más débil que el ejecutor". `configured` y `executor` son { model: id completo, variant }.
 * Devuelve { model, variant, tier, adjusted, warning } con warning 'tier_unknown' si falta algún tier.
 */
export function judgeFor({ plan = null, configured, executor }) {
  const configuredTier = tierOf(plan, configured.model), executorTier = tierOf(plan, executor.model);
  const keep = { model: configured.model, variant: configured.variant ?? null, tier: configuredTier, adjusted: false, warning: null };
  if (configuredTier === null || executorTier === null) return { ...keep, warning: 'tier_unknown' };
  const rank = variant => VARIANTS.indexOf(variant);
  if (configured.model === executor.model) {
    if (rank(executor.variant) > rank(configured.variant)) return { ...keep, variant: executor.variant, adjusted: true };
    return keep;
  }
  if (configuredTier >= executorTier) return keep;
  // Tier menor: el judge pasa al modelo del ejecutor. Una variante de otro cliente no es válida allí.
  const sameClient = executionRoute(configured.model)?.client === executionRoute(executor.model)?.client;
  const variant = sameClient && configured.variant ? configured.variant : executor.variant ?? configured.variant ?? null;
  return { model: executor.model, variant, tier: executorTier, adjusted: true, warning: null };
}

// Campo escalation del contrato a partir de una resolución del archivo (source 'models-file').
function escalationOf(plan, resolved) {
  const ladder = resolved.ladder.map(rung => ({ model: rung.model, ...(rung.variant ? { variant: rung.variant } : {}), tier: rung.tier }));
  const { maxSteps, roundsPerStep, on, carry } = plan.escalation;
  return { ladder, maxSteps: Math.min(maxSteps, ladder.length - 1), roundsPerStep, on: [...on], carry };
}

// Ejecutor de un contrato o hijo. Lo declarado se respeta tal cual (sin escalera salvo que la declare);
// sin entrada en el archivo ni CLI no se escribe nada y el runtime conserva su comportamiento.
function assignExecutor(target, resolved, plan) {
  if (target.model !== undefined || !resolved.model) return target;
  if (target.variant !== undefined) return { ...target, model: resolved.model };
  const variant = resolved.variant ? { variant: resolved.variant } : {};
  if (resolved.source !== 'models-file') return { ...target, model: resolved.model, ...variant };
  return { ...target, model: resolved.model, ...variant, escalation: escalationOf(plan, resolved) };
}

/**
 * Resuelve al crear el contrato model/variant/escalation del ejecutor (o de cada hijo del plan) y judge.{model,variant}.
 * `input` es un contrato sin normalizar; `cli` lleva { model, variant } de la CLI (fijan el ejecutor y desactivan la escalera).
 * Los flags del judge llegan ya escritos en input.judge: lo declarado allí se respeta y la admisión lo compara con el ejecutor.
 * `autoJudge` (por defecto true) permite el judge ligero de lanes.direct.judge.auto en un direct sin judge; el llamador lo
 * pasa a false con --no-judge o cuando la política exige judge (ese caso pide uno completo, nunca el ligero).
 * Sin plan devuelve el mismo objeto: sin archivo nada cambia.
 */
export function assignModels(input, { plan = null, cli = {}, complexity, autoJudge = true } = {}) {
  if (!plan || input.lane === 'live') return input;
  const spec = structuredClone(input), risk = spec.classification?.risk, profile = spec.profile;
  const light = plan.lanes.direct?.judge;
  // Judge ligero: sin requirements (evalúa goal, y tests si los toca) y con presupuesto acotado. Lo explícito nunca se toca.
  // `auto: true` conserva el ligero de siempre; un objeto lo hace proporcional: el contrato lleva judge.auto con el umbral.
  // Perfil abstract: nunca proporcional (un cambio de diseño pequeño también se juzga), así que no se escribe judge.auto.
  if (autoJudge && spec.lane === 'direct' && spec.judge === undefined && spec.git === undefined && light?.auto) {
    spec.judge = { requirements: [], budget: { ...LIGHT_JUDGE_BUDGET, ...light.budget }, ...(light.auto === true || profile === 'abstract' ? {} : { auto: { ...light.auto } }) };
  }
  // Rechazo dirigido: solo en una card con plan y judge; lo declarado en el contrato se respeta.
  const retry = plan.lanes.coordinated?.judge?.retryChildren;
  if (retry && spec.coordination && spec.judge !== undefined && spec.coordination.retryChildren === undefined) spec.coordination.retryChildren = { ...retry };
  const role = (lane, name) => resolveRole({ plan, lane, role: name, complexity, risk, profile, cli });
  let executors;
  if (spec.coordination?.children) {
    spec.coordination.children = spec.coordination.children.map(child => assignExecutor(child, role('coordinated', 'children'), plan));
    executors = spec.coordination.children;
  } else if (spec.lane !== 'coordinated') {
    Object.assign(spec, assignExecutor(spec, role(spec.lane, 'executor'), plan));
    executors = [spec];
  } else executors = [spec];
  if (spec.judge && spec.judge.model === undefined) {
    const entry = resolveRole({ plan, lane: spec.lane, role: 'judge' });
    if (entry.model) {
      const configured = { model: entry.model, variant: spec.judge.variant ?? entry.variant };
      const strongest = executors.filter(item => item.model !== undefined)
        .reduce((best, item) => best && (tierOf(plan, best.model) ?? 0) >= (tierOf(plan, item.model) ?? 0) ? best : item, null);
      const picked = strongest ? judgeFor({ plan, configured, executor: { model: strongest.model, variant: strongest.variant ?? null } }) : configured;
      // En Claude Code el judge solo usa la variante declarada: con judge del archivo se escribe siempre explícita.
      const variant = spec.judge.variant ?? picked.variant;
      spec.judge = { ...spec.judge, model: picked.model, ...(variant ? { variant } : {}) };
      // Cascada del carril: solo con el judge resuelto por el archivo y nunca en perfil abstract. El runtime decide en
      // cada ronda si se aplica (política, tier del ejecutor, ítem visual); aquí solo viaja el judge barato con su tier.
      const cascade = plan.lanes[spec.lane]?.judge?.cascade;
      if (cascade && profile !== 'abstract' && spec.judge.cascade === undefined) {
        const first = plan.models[cascade.first.model];
        spec.judge.cascade = { first: { model: first.id, ...(cascade.first.variant ? { variant: cascade.first.variant } : {}), tier: first.tier } };
      }
    }
  }
  return spec;
}

/**
 * Reglas de modelos en la admisión (contrato ya normalizado). Devuelve errores:
 * - judge.variant inválida para un judge efectivo claude-code/* (antes de gastar el ejecutor);
 * - judge fijado (CLI o contrato) con tier menor que el del ejecutor inicial más fuerte. Con tier desconocido no se decide.
 */
export function modelAdmission(spec, plan = null) {
  const errors = [], judge = spec.judge;
  if (!judge) return errors;
  const effective = judge.model ?? spec.model;
  if (judge.variant !== undefined && effective?.startsWith('claude-code/') && !VARIANTS.includes(judge.variant)) {
    errors.push(`judge.variant inválida para ${effective}: ${judge.variant}; Claude Code admite ${VARIANTS.join('|')}`);
  }
  if (!plan || judge.model === undefined) return errors;
  const executors = spec.coordination?.children?.length ? spec.coordination.children.map(child => child.model ?? spec.model) : [spec.model];
  const judgeTier = tierOf(plan, judge.model), tiers = executors.map(model => model === undefined ? null : tierOf(plan, model));
  if (judgeTier === null || !tiers.length || tiers.some(tier => tier === null)) return errors;
  const top = Math.max(...tiers), strongest = executors[tiers.indexOf(top)];
  if (judgeTier < top) errors.push(`judge_weaker: judge.model ${judge.model} (tier ${judgeTier}) es más débil que el ejecutor ${strongest} (tier ${top}); declara un judge de tier >= ${top} o quítalo para que phantom.models.json lo resuelva`);
  return errors;
}
