// Vocabulario y cálculo puros para renderers: no importan validadores, I/O ni runtime.
export const TASK_STATUSES = /** @type {const} */ (['ready', 'running', 'verifying', 'recovering', 'blocked', 'completed', 'cancelled', 'expired', 'superseded']);
export const TASK_LANES = /** @type {const} */ (['inspect', 'direct', 'coordinated', 'live']);
export const BLOCK_CAUSES = /** @type {const} */ (['judge', 'provider', 'budget', 'harness', 'contract', 'work', 'interrupted', 'unknown']);
export const RUN_STATUSES = /** @type {const} */ (['running', 'recovering', 'completed', 'failed', 'cancelled', 'interrupted']);

/** Conserva ausencia de medición. Una card sin recibos de consumo no ha medido cero.
 * @param {{ tokensSpent?: number | null, childTokens?: Record<string, number | null> } | null | undefined} run
 * @returns {number | null}
 */
export function taskTokens(run) {
  if (!run) return null;
  if (Object.hasOwn(run, 'tokensSpent')) return run.tokensSpent ?? null;
  const children = Object.values(run.childTokens ?? {});
  return children.length && children.every(value => value !== null) ? children.reduce((sum, value) => sum + value, 0) : null;
}
