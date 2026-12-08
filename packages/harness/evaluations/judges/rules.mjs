import { COMMON_RULE } from '../adr/cases.mjs';

// Reglas de un objetivo para el judge estrecho (J3/J4). La división es MECÁNICA sobre el texto del objetivo, no una lista escrita a mano
// mirando los mutantes: así el judge estrecho no hereda ninguna pista de `judge.requirements` ni de los defectos.
//
// Unidades:
//   - cada viñeta de primer nivel (con sus viñetas anidadas); si la precede un párrafo que acaba en «:», ese párrafo es su prefijo;
//   - cada párrafo que no acaba en «:»;
//   - los bloques de código (interfaces) NO son reglas: pasan a `context`.
// Se descartan la regla común (la comprueba el alcance del harness, no el judge) y las reglas que ninguna lectura del parche puede
// acreditar («No rompas los tests existentes»: lo acreditan los checks visibles).
export const NON_JUDGEABLE = Object.freeze([/^No rompas los tests existentes\.?$/i]);

export function splitGoal(text) {
  const clean = String(text).replace(COMMON_RULE, '').trim();
  const blocks = [];
  let current = null, fence = null;
  const flush = () => { if (current) blocks.push(current); current = null; };
  for (const line of clean.split('\n')) {
    if (fence) {
      fence.text += `\n${line}`;
      if (/^```/.test(line)) { blocks.push(fence); fence = null; }
      continue;
    }
    if (/^```/.test(line)) { flush(); fence = { type: 'code', text: line }; continue; }
    if (!line.trim()) { flush(); continue; }
    if (/^- /.test(line)) { flush(); current = { type: 'bullet', text: line.slice(2).trim() }; continue; }
    if (current?.type === 'bullet' && /^\s+/.test(line)) { current.text += `\n${line.trim().replace(/^- /, '· ')}`; continue; }
    if (current?.type === 'para') { current.text += `\n${line.trim()}`; continue; }
    flush(); current = { type: 'para', text: line.trim() };
  }
  flush();
  if (fence) blocks.push(fence);
  const rules = [], context = [];
  let header = '';
  const judgeable = value => !NON_JUDGEABLE.some(pattern => pattern.test(value.trim()));
  for (const block of blocks) {
    if (block.type === 'code') { context.push(block.text); continue; }
    if (block.type === 'para') {
      if (block.text.endsWith(':')) { header = block.text; continue; }
      header = '';
      if (judgeable(block.text)) rules.push(block.text);
      continue;
    }
    if (judgeable(block.text)) rules.push(header ? `${header} ${block.text}` : block.text);
  }
  // «Añade tests [en `ruta`]» no se ataca con un modelo (siempre se puede inventar un caso que ningún test cubre): se comprueba que el archivo
  // exista en el parche (J3/J4 lo hacen en el script). El resto de la regla, si queda algo, sigue siendo una regla.
  const testChecks = [], kept = [];
  for (const rule of rules) {
    let text = rule;
    for (const match of [...rule.matchAll(TESTS_SENTENCE)]) { testChecks.push({ path: match[1] ?? null }); text = text.replace(match[0], ''); }
    text = text.replace(/\s+/g, ' ').trim();
    if (text && !/^[\s.;:,]*$/.test(text) && !/^(Reglas|Interfaz):?$/.test(text)) kept.push(text);
  }
  return { rules: kept.map((rule, i) => ({ id: `r${i + 1}`, text: rule })), context, testChecks };
}

const TESTS_SENTENCE = /\s*Añade tests(?: en `([^`]+)`)?\.?/g;

/** Objetivos del caso: uno para las tareas simples; el del padre y el de cada hijo para las coordinadas. */
export function goalsOf(caseDef) {
  if (caseDef.kind !== 'coordinated') return [{ key: 'task', goal: caseDef.goal }];
  return [{ key: 'parent', goal: caseDef.goal }, ...caseDef.coordination.children.map(child => ({ key: child.key, goal: child.goal }))];
}

/** Todas las reglas del caso con id único (`<hijo>.rN`, `task.rN` en las simples) y su origen. */
export function rulesOf(caseDef) {
  const result = [];
  for (const { key, goal } of goalsOf(caseDef)) {
    // El objetivo del padre de una tarea coordinada es un resumen de una frase: no se puede atacar con una entrada concreta; los hijos lo detallan.
    if (key === 'parent') continue;
    const { rules, context } = splitGoal(goal);
    for (const rule of rules) result.push({ id: `${key}.${rule.id}`, key, text: rule.text, context });
  }
  return result;
}

/** Comprobaciones de tests que hace el script (sin modelo): archivo nombrado, o cualquier archivo de tests si el objetivo no nombra ninguno. */
export function testChecksOf(caseDef) {
  const result = [];
  for (const { key, goal } of goalsOf(caseDef)) for (const check of splitGoal(goal).testChecks) result.push({ id: `${key}.tests${check.path ? `:${check.path}` : ''}`, key, path: check.path });
  return result;
}

/** Lotes consecutivos de hasta `size` reglas (pueden mezclar hijos: el id de cada regla lleva el del hijo y el prompt trae todos los objetivos). */
export function batchRules(rules, size = 6) {
  if (!Number.isInteger(size) || size < 1) throw new Error('batchRules: size debe ser un entero >= 1');
  const batches = [];
  for (let i = 0; i < rules.length; i += size) batches.push(rules.slice(i, i + size));
  return batches;
}

/** Texto de todos los objetivos del caso (contexto de cada llamada y base de la comprobación de `justification` de J4). */
export const goalText = caseDef => goalsOf(caseDef).map(({ key, goal }) => (caseDef.kind === 'coordinated' ? `[${key === 'parent' ? 'objetivo general' : `hijo ${key}`}]\n` : '') + goal.trim()).join('\n\n');
