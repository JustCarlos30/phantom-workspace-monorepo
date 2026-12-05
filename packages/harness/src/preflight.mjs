import { workspaceRoot, snapshot } from './workspace.mjs';
import { check, checkTiming, evaluateCheckBaseline, measuredCheck } from './checks.mjs';

// Reglas de admisión sobre los resultados base; mismo orden y textos que el preflight de un run.
export function baselineProblem(baseline, checks) {
  const uncontrolled = baseline.find(r => r.error?.startsWith('process_guard:'));
  if (uncontrolled) return `El verificador no terminó de forma controlada: ${uncontrolled.error}`;
  if (baseline.some(r => !r.tddBaseline && ['missing_test_report', 'invalid_test_report', 'insufficient_passing_tests'].includes(r.error))) {
    return 'Las comprobaciones no acreditan pruebas suficientes; revisa filtros, reporter y mínimo requerido antes de ejecutar';
  }
  const unavailable = baseline.find(r => r.error && !r.tddBaseline && r.error !== 'test_failures');
  if (unavailable) return `Check inicial no ejecutable (${unavailable.name}): ${unavailable.error}; revisa comando, entorno y timeout en baseline-checks.json`;
  if (baseline.some((r, i) => checks[i].kind === 'regression' && !r.passed)) return 'Hay una regresión previa al cambio; consulta baseline-checks.json';
  return null;
}

export async function validateContract(spec, { signal, store } = {}) {
  const root = await workspaceRoot(spec.workspace);
  const base = await snapshot(root), timing = checkTiming(store, root);
  const results = [];
  for (const item of spec.checks) {
    signal?.throwIfAborted();
    results.push(evaluateCheckBaseline(await measuredCheck(item, s => check(root, s, signal), timing), item));
  }
  const baseline = results.map(r => ({ name: r.name, passed: r.passed, error: r.error ?? null, tests: r.tests?.counts?.passed ?? null }));
  if ((await snapshot(root)).hash !== base.hash) return { ok: false, error: 'Las comprobaciones iniciales modificaron el workspace; revisa sus efectos', baseline };
  const error = baselineProblem(results, spec.checks);
  return { ok: error === null, error, baseline };
}
