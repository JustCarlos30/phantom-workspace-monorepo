// Fachada compatible: normalizar es independiente; la admisión consulta política y filesystem.
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { contract } from './contract-schema.mjs';
import { isNodeTest } from './test-report.mjs';
import { judgePolicy, judgeRequiredFiles } from './policy.mjs';
import { boundedPath } from './workspace.mjs';
import { readSource, CONTEXT_LIMITS } from './delegation-context.mjs';
export { contract, MAX_CHILDREN, TASK_BUDGET_CEILING, budgetCeiling } from './contract-schema.mjs';
export { relativeFile } from './path-rules.mjs';

export const LINT_LIMITS = { goalChars: 1500, maxTokens: 1000000 };

// `models`: plan ya cargado de phantom.models.json (null = sin archivo); sin indicarlo se lee el del workspace.
export async function lintContract(input, normalized = contract(input), { models } = {}) {
  const errors = [], warnings = [];
  try {
    const files = judgeRequiredFiles(await judgePolicy(normalized.workspace), normalized.scope);
    if (!normalized.judge && files.length) errors.push(`judge obligatorio por política (phantom.policy.json): ${files.join(', ')}`);
    const risk = normalized.classification?.risk;
    if (files.length && risk && risk !== 'high') errors.push(`classification.risk ${risk} insuficiente: el alcance toca rutas judgeRequired (${files.join(', ')}) y el piso es riesgo alto`);
  } catch (error) { errors.push(error.message); }
  if (normalized.judge) {
    // Import diferido: model-routing carga phantom.models.json y su validación, que este módulo no necesita al cargar.
    const { loadModelPlan, modelAdmission } = await import('./model-routing.mjs');
    let plan = models ?? null;
    if (models === undefined) {
      try { plan = await loadModelPlan(normalized.workspace); } catch (error) { errors.push(error.message); }
    }
    errors.push(...modelAdmission(normalized, plan));
  }
  const inspect = async (raw, spec, prefix = '') => {
    const error = message => errors.push(`${prefix}${message}`);
    const warn = message => warnings.push(`${prefix}${message}`);
    for (const file of spec.scope) {
      try {
        if ((await stat(path.resolve(normalized.workspace, file))).isDirectory()) { error(`scope ${file}: se requiere un archivo exacto, no un directorio`); continue; }
      } catch (failure) { if (!['ENOENT', 'ENOTDIR'].includes(failure.code)) throw failure; }
      try {
        const { absolute } = await boundedPath(normalized.workspace, file, { write: true });
        try {
          if (!(await stat(absolute)).isFile()) { error(`scope ${file}: se requiere un archivo exacto, no un directorio u otro tipo; declara sus archivos individuales`); continue; }
        } catch (failure) { if (failure.code !== 'ENOENT') throw failure; }
      } catch (failure) {
        error(failure.code === 'ENOTDIR' ? `scope ${file}: un componente padre no es un directorio` : `scope ${file}: ${failure.message}`);
      }
    }
    for (const [i, check] of spec.checks.entries()) {
      for (const arg of check.argv.slice(1)) {
        if (!path.isAbsolute(arg)) continue;
        const relative = path.relative(normalized.workspace, arg);
        if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) error(`check ${check.name}: ruta absoluta fuera del workspace: ${arg}; los checks deben vivir en el repo y poder protegerse`);
      }
      const [command, ...args] = check.argv;
      const tests = isNodeTest(check.argv) || /^(npm)(\.cmd|\.exe)?$/i.test(path.basename(command)) && (args[0] === 'test' || args[0] === 'run' && args[1]?.startsWith('test'));
      if (tests && raw.checks?.[i]?.timeoutMs === undefined) warn(`check ${check.name}: tests sin timeoutMs explícito (default 30 s)`);
    }
    if (spec.lane === 'coordinated' && !spec.coordination?.children?.length) warn('card sin plan de hijos: un solo agente ejecutará todo el alcance');
    if (spec.scope.length > 10 && raw.budget === undefined) warn('scope de más de 10 archivos sin budget explícito');
    if (spec.scope.length > 5 && spec.budget.maxRepairs === 0) warn('maxRepairs 0 con más de 5 archivos en scope');
  };
  await inspect(input, normalized);
  let contextBytes = 0;
  for (const source of normalized.coordination?.context?.sources ?? []) {
    try { contextBytes += (await readSource(normalized.workspace, source)).bytes; }
    catch (error) { errors.push(`coordination.context: ${error.message}`); }
  }
  if (contextBytes > CONTEXT_LIMITS.totalBytes) errors.push(`coordination.context: context_budget_exceeded: los cuerpos suman ${contextBytes} bytes y el máximo es ${CONTEXT_LIMITS.totalBytes}`);
  if (normalized.coordination) {
    for (const [field, label] of [['maxTurns', 'turnos'], ['maxTools', 'herramientas']]) {
      const local = normalized.coordination.children.reduce((sum, c) => sum + c.budget[field], 0);
      if (normalized.budget[field] < local) warnings.push(`${field}: tope agregado compartido de ${normalized.budget[field]} ${label} inferior a la capacidad local total de los hijos (${local}); los hijos compartirán ese límite del padre`);
    }
  }
  for (const child of normalized.coordination?.children ?? []) {
    await inspect(input.coordination.children.find(item => item.key === child.key), child, `${child.key}: `);
  }
  const children = normalized.coordination?.children ?? [];
  // Perfil abstract sin check visual: el judge solo podrá leer el parche, no ver el resultado renderizado.
  if (normalized.profile === 'abstract' && ![...normalized.checks, ...children.flatMap(child => child.checks)].some(check => check.kind === 'visual')) {
    warnings.push('visual_check_missing: perfil abstract sin ningún check kind "visual"; el judge no podrá ver el resultado renderizado y juzgará el diseño leyendo el parche (declara un check visual con screenshots)');
  }
  if (normalized.judge && normalized.goal.length > LINT_LIMITS.goalChars) warnings.push(`long_goal: el goal tiene ${normalized.goal.length} caracteres (más de ${LINT_LIMITS.goalChars}); el judge puede no verificar entero un objetivo largo: pasa el detalle a judge.requirements o referencia archivos`);
  if (normalized.lane === 'direct' && normalized.budget.maxTokens > LINT_LIMITS.maxTokens) warnings.push(`budget_oversized: budget.maxTokens ${normalized.budget.maxTokens} supera ${LINT_LIMITS.maxTokens}`);
  for (const child of children) {
    for (const check of child.checks) {
      const twin = normalized.checks.find(c => JSON.stringify(c.argv) === JSON.stringify(check.argv));
      if (twin) warnings.push(`heavy_check_per_child: el hijo ${child.key} declara el check ${check.name} con el mismo argv que el check del conjunto ${twin.name}; el check del conjunto ya lo cubre una vez`);
    }
    if (child.goal.length > LINT_LIMITS.goalChars) warnings.push(`long_goal: el goal del hijo ${child.key} tiene ${child.goal.length} caracteres (más de ${LINT_LIMITS.goalChars}); el judge puede no verificar entero un objetivo largo: pasa el detalle a judge.requirements o referencia archivos`);
    if (child.model === undefined && normalized.model === undefined) warnings.push(`model_undeclared: el hijo ${child.key} no declara model y el contrato tampoco`);
    if (child.budget.maxTokens > LINT_LIMITS.maxTokens) warnings.push(`budget_oversized: el hijo ${child.key} declara budget.maxTokens ${child.budget.maxTokens}, más de ${LINT_LIMITS.maxTokens}`);
  }
  return { errors, warnings };
}
