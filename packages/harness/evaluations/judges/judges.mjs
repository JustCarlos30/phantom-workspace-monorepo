import { fileURLToPath } from 'node:url';

// Variantes de judge del experimento. Los modelos y el esfuerzo son los del judge actual del harness (phantom.models.json: sonnet/haiku medium).
export const judgesDir = fileURLToPath(new URL('.', import.meta.url));
export const RUNNER_FILE = fileURLToPath(new URL('./j4-runner.mjs', import.meta.url));
export const DEFECTS_FILE = fileURLToPath(new URL('./defects.json', import.meta.url));

export const MUTANTS_DIR = fileURLToPath(new URL('./mutants/', import.meta.url));

export const SONNET = 'claude-code/sonnet';
export const HAIKU = 'claude-code/haiku';
export const VARIANT = 'medium';

// Presupuesto por llamada de los judges estrechos: más corto que el del judge actual (300 s, 16 turnos, 150 k tokens), porque cada llamada
// evalúa solo un lote de reglas. `maxTokens` no cuenta la caché, como en el judge actual.
export const NARROW_BUDGET = Object.freeze({ timeoutMs: 240000, maxTurns: 12, maxTools: 24, maxTokens: 100000 });

export const JUDGES = Object.freeze({
  J0: { id: 'J0', name: 'Control sin modelo (checks visibles)', model: null, variant: null, kind: 'control' },
  J1: { id: 'J1', name: 'Judge actual del harness, Sonnet medium (línea base)', model: SONNET, variant: VARIANT, kind: 'harness' },
  J2: { id: 'J2', name: 'Judge actual del harness, Haiku medium (mismo prompt)', model: HAIKU, variant: VARIANT, kind: 'harness' },
  J3: { id: 'J3', name: 'Haiku estrecho y adversarial por lote de reglas', model: HAIKU, variant: VARIANT, kind: 'narrow' },
  J4: { id: 'J4', name: 'J3 + casos de prueba ejecutados de forma determinista (solo funciones puras)', model: HAIKU, variant: VARIANT, kind: 'narrow-exec' },
});
export const JUDGE_IDS = Object.freeze(['J1', 'J2', 'J3', 'J4']);
export const ALL_JUDGE_IDS = Object.freeze(['J0', ...JUDGE_IDS]);
