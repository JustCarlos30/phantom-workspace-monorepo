// Judge elevado por escalado. coordination.mjs lo importa de aquí y no de runtime.mjs, que carga coordination de
// forma diferida: así el grafo del harness no tiene ciclos. runtime.mjs conserva por ahora una copia idéntica
// (pendiente: que la reexporte desde este módulo).
import { loadModelPlan, modelTier, VARIANTS } from './model-routing.mjs';

/**
 * "El judge nunca es más débil que el ejecutor" con escalado: `floor` es el peldaño alcanzado ({ model, variant, tier })
 * y `ladders` las escaleras de los contratos implicados. El tier del judge sale de esas escaleras o, si no figura,
 * de phantom.models.json; con tier desconocido o sin `floor` se conserva el judge tal cual.
 * Al elevarlo, el judge pasa al modelo del peldaño con variante no inferior a la declarada; sin variante declarada
 * en Claude Code no se fija ninguna, porque allí solo se ejecuta la declarada.
 */
export async function escalatedJudge({ root, ladders = [], floor, model, variant, declaredVariant }) {
  const keep = { model, variant, elevated: false };
  if (!floor || typeof model !== 'string') return keep;
  const listed = ladders.flat().filter(rung => rung.model === model).map(rung => rung.tier);
  let tier = listed.length ? Math.max(...listed) : null;
  if (tier === null) {
    try { tier = modelTier(await loadModelPlan(root), model); }
    catch { tier = null; }
  }
  if (tier === null || tier >= floor.tier) return keep;
  let elevated;
  if (floor.model.startsWith('claude-code/')) {
    const rank = value => VARIANTS.indexOf(value);
    elevated = declaredVariant === undefined ? undefined
      : floor.variant !== undefined && rank(floor.variant) > rank(declaredVariant) ? floor.variant : declaredVariant;
  } else elevated = declaredVariant ?? floor.variant;
  return { model: floor.model, variant: elevated, elevated: true, from: { model, variant: variant ?? null, tier } };
}

// Spec que recibe el judge: si se elevó, model y variant viajan en spec.judge (Claude Code solo ejecuta la declarada).
export const judgeSpecFor = (spec, effective) => effective.elevated
  ? { ...spec, judge: { ...spec.judge, model: effective.model, ...(effective.variant !== undefined ? { variant: effective.variant } : {}) } }
  : spec;
