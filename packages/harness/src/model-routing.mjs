import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { executionRoute, variantRank } from './engine-rules.mjs';
import { engineDenial } from './policy.mjs';
import { TASK_LANES } from './task-vocabulary.mjs';
import { parseModelPlan as parsePlan, LIGHT_JUDGE_BUDGET, VARIANTS } from './model-plan.mjs';
export { VARIANTS, ESCALATION_TRIGGERS, ESCALATION_CARRY, LIGHT_JUDGE_BUDGET, LIGHT_JUDGE_THRESHOLD, RETRY_CHILDREN_DEFAULT, RETRY_CHILDREN_MAX,
  TASK_PROFILES, PROFILE_VIAS, PROFILE_CLASSIFIER_THRESHOLD, PROFILE_CLASSIFIER_BUDGET } from './model-plan.mjs';

// Esquema, carga y resolución de phantom.models.json. Solo funciones puras salvo loadModelPlan;
// no conoce los valores por defecto actuales: sin entrada devuelve model: null y el llamador los conserva.

/** Valida un documento ya parseado y devuelve el plan normalizado; lanza models_invalid: <clave>: <motivo>. Reglas en model-plan.mjs. */
export const parseModelPlan = (raw, { policy } = {}) => parsePlan(raw, { policy, deny: engineDenial });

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
  // Orden común de esfuerzo (engine-rules.EFFORT_ORDER), no la lista de Claude Code: en OpenCode las variantes son
  // las del modelo. Una variante sin rango conocido (p. ej. `thinking`) no se compara y el judge se conserva.
  if (configured.model === executor.model) {
    const executorRank = variantRank(executor.variant), configuredRank = variantRank(configured.variant);
    if (executorRank >= 0 && (configured.variant == null || configuredRank >= 0) && executorRank > configuredRank) return { ...keep, variant: executor.variant, adjusted: true };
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
