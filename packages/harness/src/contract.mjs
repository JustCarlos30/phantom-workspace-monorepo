import path from 'node:path';
import { stat } from 'node:fs/promises';
import { isNodeTest, isNpmScript } from './test-report.mjs';
import { skillRequirements } from './skill-format.mjs';
import { judgePolicy, judgeRequiredFiles } from './policy.mjs';
import { boundedPath } from './workspace.mjs';
import { normalizeContext, readSource, CONTEXT_LIMITS } from './delegation-context.mjs';

export function relativeFile(value) {
  if (typeof value !== 'string' || !value || value.includes('\0') || value.includes('\\') || path.isAbsolute(value)) {
    throw new Error(`Ruta relativa inválida: ${value}`);
  }
  const parts = value.split('/');
  if (parts.some(p => !p || ['.', '..', '.git', '.phantom'].includes(p)) || /[*?\[\]]/.test(value)) {
    throw new Error(`Se requiere una ruta exacta dentro del workspace: ${value}`);
  }
  return value;
}

function positive(value, name, max) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error(`${name} debe estar entre 1 y ${max}`);
  return value;
}

// Techo por tarea direct/inspect/hijo; un padre con plan admite la suma máxima de sus hijos.
export const MAX_CHILDREN = 8;
export const TASK_BUDGET_CEILING = { maxTurns: 1000, maxTools: 5000 };
export function budgetCeiling(coordinating) {
  const factor = coordinating ? MAX_CHILDREN : 1;
  return { maxTurns: TASK_BUDGET_CEILING.maxTurns * factor, maxTools: TASK_BUDGET_CEILING.maxTools * factor };
}

function normalizeClassification(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('classification inválida');
  for (const key of Object.keys(value)) if (!['mode', 'risk', 'reasons', 'docs'].includes(key)) throw new Error(`Campo de classification desconocido: ${key}`);
  if (!['research', 'exploration', 'defined'].includes(value.mode)) throw new Error('classification.mode: research, exploration o defined');
  if (!['low', 'medium', 'high'].includes(value.risk)) throw new Error('classification.risk: low, medium o high');
  const list = (items, name, min, max) => {
    if (!Array.isArray(items) || items.length < min || items.length > max || items.some(item => typeof item !== 'string' || !item.trim() || item.trim().length > 500)) {
      throw new Error(`classification.${name} requiere de ${min} a ${max} strings no vacíos de hasta 500 caracteres`);
    }
    const trimmed = items.map(item => item.trim());
    if (new Set(trimmed).size !== trimmed.length) throw new Error(`classification.${name} no admite duplicados`);
    return trimmed;
  };
  return { mode: value.mode, risk: value.risk, reasons: list(value.reasons, 'reasons', 1, 5),
    ...(value.docs !== undefined ? { docs: list(value.docs, 'docs', 0, 10) } : {}) };
}

export function contract(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Contrato inválido');
  const allowed = ['goal', 'lane', 'workspace', 'scope', 'checks', 'budget', 'dependencies', 'skills', 'coordination', 'git', 'judge', 'shell', 'model', 'variant', 'classification', 'readScope'];
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new Error(`Campo de contrato desconocido: ${key}`);
  if (typeof input.goal !== 'string' || !input.goal.trim()) throw new Error('Falta el objetivo');
  if (!['inspect', 'direct', 'coordinated', 'live'].includes(input.lane)) throw new Error('Carril: inspect, direct, coordinated o live');
  const liveJudged = input.lane === 'live' && ['medium', 'high'].includes(input.classification?.risk);
  if (input.lane === 'live') for (const key of ['judge', 'git', 'shell', 'coordination', 'dependencies', 'skills', 'model', 'variant']) if (input[key] !== undefined && !(liveJudged && ['judge', 'model'].includes(key))) throw new Error(`El carril live no admite ${key}${key === 'judge' || key === 'model' ? ' sin classification.risk medium o high' : ''}`);
  if (input.judge !== undefined && input.lane !== 'direct' && !liveJudged && (input.lane !== 'coordinated' || !input.coordination)) throw new Error('judge requiere una card con plan coordination o una tarea direct');
  if (input.lane === 'direct' && input.judge !== undefined && input.git !== undefined) throw new Error('judge no se combina con git en una tarea direct');
  if (typeof input.workspace !== 'string' || !path.isAbsolute(input.workspace)) throw new Error('workspace debe ser una ruta absoluta');
  const scope = [...new Set((input.scope ?? []).map(relativeFile))];
  if (input.lane === 'inspect' && scope.length) throw new Error('La inspección no tiene alcance de escritura');
  if (input.lane !== 'inspect' && !scope.length) throw new Error('Falta el alcance de escritura');
  const checks = (input.checks ?? []).map((check, i) => {
    for (const key of Object.keys(check)) if (!['name', 'kind', 'argv', 'cwd', 'protect', 'timeoutMs', 'minPassedTests', 'minNewPassedTests', 'affected', 'affectedScope'].includes(key)) throw new Error(`Campo de check desconocido: ${key}`);
    if (!check.name || !Array.isArray(check.argv) || !check.argv.length || check.argv.some(a => typeof a !== 'string' || a.includes('\0'))) {
      throw new Error(`Check ${i}: se requieren name y argv`);
    }
    const kind = check.kind ?? 'acceptance';
    if (!['acceptance', 'regression'].includes(kind)) throw new Error('Check kind: acceptance o regression');
    const cwd = check.cwd ?? '.';
    if (cwd !== '.') relativeFile(cwd);
    if (check.minPassedTests !== undefined && !isNodeTest(check.argv)) throw new Error('minPassedTests requiere ejecutar node --test directamente');
    if (check.minNewPassedTests !== undefined && !isNodeTest(check.argv)) throw new Error('minNewPassedTests requiere ejecutar node --test directamente');
    if (check.affected !== undefined && typeof check.affected !== 'boolean') throw new Error('check.affected debe ser booleano');
    if (check.affected && !isNodeTest(check.argv) && !isNpmScript(check.argv)) throw new Error('affected requiere node --test, npm test o npm run SCRIPT');
    // Por defecto los tests se reducen a los que tocan el scope; affected: false fuerza la suite completa.
    const affected = check.affected ?? (isNodeTest(check.argv) || isNpmScript(check.argv));
    return { name: check.name, kind, argv: check.argv,
      ...(affected ? { affected: true, affectedScope: scope } : {}), cwd, protect: (check.protect ?? []).map(relativeFile), timeoutMs: positive(check.timeoutMs ?? 30000, 'check.timeoutMs', 300000),
      ...(isNodeTest(check.argv) ? { minPassedTests: positive(check.minPassedTests ?? 1, 'check.minPassedTests', 1000000) } : {}),
      ...(check.minNewPassedTests !== undefined ? { minNewPassedTests: positive(check.minNewPassedTests, 'check.minNewPassedTests', Number.MAX_SAFE_INTEGER) } : {}),
    };
  });
  if (new Set(checks.map(c => c.name)).size !== checks.length) throw new Error('Los nombres de checks deben ser únicos');
  if (input.lane === 'direct' && !checks.length) throw new Error('Un cambio directo requiere comprobaciones de aceptación');
  if (input.lane === 'inspect' && checks.length) throw new Error('La inspección usa herramientas de lectura; no ejecuta comandos');
  const protectedFiles = new Set(checks.flatMap(c => c.protect));
  for (const file of scope) {
    if ([...protectedFiles].some(protectedFile => file === protectedFile || file.startsWith(`${protectedFile}/`) || protectedFile.startsWith(`${file}/`)) || /(^|\/)(AGENTS\.md|phantom\.policy\.json)(\/|$)/.test(file)) throw new Error(`Archivo protegido dentro del alcance: ${file}`);
  }
  for (const file of scope) for (const other of scope) if (other.startsWith(`${file}/`)) throw new Error(`Alcances incompatibles de archivo/directorio: ${file}`);
  const b = input.budget ?? {};
  for (const key of Object.keys(b)) if (!['timeoutMs', 'maxTurns', 'maxTools', 'maxRepairs', 'maxTokens'].includes(key)) throw new Error(`Límite desconocido: ${key}`);
  const maxRepairs = b.maxRepairs ?? 0;
  if (!Number.isSafeInteger(maxRepairs) || maxRepairs < 0 || maxRepairs > 3) throw new Error('maxRepairs debe estar entre 0 y 3');
  const dependencies = input.dependencies ?? [];
  if (!Array.isArray(dependencies) || dependencies.some(d => typeof d !== 'string' || !d)) throw new Error('Dependencias inválidas');
  if (input.model !== undefined && (typeof input.model !== 'string' || !/^[^/]+\/.+$/.test(input.model))) throw new Error('model requiere proveedor/modelo');
  if (input.variant !== undefined && (typeof input.variant !== 'string' || !input.variant.trim())) throw new Error('variant requiere un string no vacío');
  const ceiling = budgetCeiling(input.lane === 'coordinated' && input.coordination !== undefined);
  const result = {
    goal: input.goal.trim(), lane: input.lane, workspace: path.resolve(input.workspace), scope, checks,
    dependencies: [...new Set(dependencies)],
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(input.variant !== undefined ? { variant: input.variant.trim() } : {}),
    ...(input.skills !== undefined ? { skills: skillRequirements(input.skills) } : {}),
    budget: { timeoutMs: positive(b.timeoutMs ?? 180000, 'timeoutMs', 3600000), maxTurns: positive(b.maxTurns ?? 8, 'maxTurns', ceiling.maxTurns), maxTools: positive(b.maxTools ?? 40, 'maxTools', ceiling.maxTools), maxRepairs, ...(b.maxTokens !== undefined ? { maxTokens: positive(b.maxTokens, 'maxTokens', 100000000) } : {}) },
  };
  if (input.classification !== undefined) result.classification = normalizeClassification(input.classification);
  // Opt-in: con readScope, Read/Grep/Glob solo ven el scope y estas rutas (archivos o directorios exactos).
  if (input.readScope !== undefined) {
    if (!['direct', 'inspect'].includes(input.lane)) throw new Error('readScope requiere un contrato direct o inspect (o un hijo del plan)');
    if (!Array.isArray(input.readScope) || input.readScope.length > 64) throw new Error('readScope requiere un array de hasta 64 rutas relativas');
    result.readScope = [...new Set(input.readScope.map(relativeFile))];
  }
  if (input.coordination !== undefined) {
    if (input.lane !== 'coordinated') throw new Error('coordination requiere el carril coordinated');
    if (!checks.length) throw new Error('La coordinación requiere comprobaciones del conjunto');
    if (maxRepairs) throw new Error('Las reparaciones se declaran por hijo; el padre requiere maxRepairs: 0');
    const plan = input.coordination;
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('Plan de coordinación inválido');
    for (const key of Object.keys(plan)) if (!['children', 'maxConcurrency', 'failureMode', 'context'].includes(key)) throw new Error(`Campo de coordinación desconocido: ${key}`);
    if (plan.failureMode !== undefined && !['fail-fast', 'continue-independent'].includes(plan.failureMode)) throw new Error('coordination.failureMode debe ser fail-fast o continue-independent');
    if (!Array.isArray(plan.children) || !plan.children.length || plan.children.length > MAX_CHILDREN) throw new Error(`La coordinación admite de 1 a ${MAX_CHILDREN} hijos directos`);
    const keys = new Set(), owners = new Map();
    const children = plan.children.map(child => {
      if (!child || typeof child !== 'object' || Array.isArray(child)) throw new Error('Contrato de hijo inválido');
      for (const key of Object.keys(child)) if (!['key', 'goal', 'scope', 'checks', 'budget', 'dependencies', 'skills', 'model', 'variant', 'readScope'].includes(key)) throw new Error(`Campo de hijo desconocido: ${key}`);
      if (typeof child.key !== 'string' || !/^[a-z][a-z0-9_-]{0,47}$/.test(child.key) || keys.has(child.key)) throw new Error('Cada hijo requiere una key única (letras minúsculas, números, guion)');
      keys.add(child.key);
      const { key, ...fields } = child;
      const normalized = contract({ ...fields, lane: 'direct', workspace: result.workspace });
      for (const file of normalized.scope) {
        if (!scope.includes(file)) throw new Error(`Alcance del hijo fuera del padre: ${file}`);
        if (owners.has(file)) throw new Error(`Alcances de hijos solapados: ${file}`);
        owners.set(file, key);
      }
      const { lane, workspace, ...spec } = normalized;
      return { key, ...spec };
    });
    if (scope.some(file => !owners.has(file))) throw new Error('Cada archivo del padre debe tener un hijo propietario');
    for (const file of scope) for (const other of scope) if (other.startsWith(`${file}/`)) throw new Error(`Alcances incompatibles de archivo/directorio: ${file}`);
    const allProtected = new Set([...protectedFiles, ...children.flatMap(c => c.checks.flatMap(check => check.protect))]);
    if (scope.some(file => allProtected.has(file))) throw new Error('Un hijo no puede editar comprobaciones protegidas del conjunto o de otro hijo');
    const visiting = new Set(), visited = new Set(), byKey = new Map(children.map(c => [c.key, c]));
    const visit = key => {
      if (!keys.has(key)) throw new Error(`Dependencia de hijo desconocida: ${key}`);
      if (visiting.has(key)) throw new Error('Ciclo en las dependencias de hijos');
      if (visited.has(key)) return;
      visiting.add(key); byKey.get(key).dependencies.forEach(visit); visiting.delete(key); visited.add(key);
    };
    children.forEach(c => visit(c.key));
    result.coordination = { maxConcurrency: positive(plan.maxConcurrency ?? 2, 'maxConcurrency', 4), ...(plan.failureMode !== undefined ? { failureMode: plan.failureMode } : {}),
      ...(plan.context !== undefined ? { context: normalizeContext(plan.context, keys) } : {}), children };
    // Sin límite explícito, el padre admite la capacidad local total de sus hijos; uno explícito es un tope global intencional.
    if (b.maxTurns === undefined) result.budget.maxTurns = positive(children.reduce((sum, c) => sum + c.budget.maxTurns, 0), 'maxTurns', ceiling.maxTurns);
    if (b.maxTools === undefined) result.budget.maxTools = positive(children.reduce((sum, c) => sum + c.budget.maxTools, 0), 'maxTools', ceiling.maxTools);
  }
  if (input.judge !== undefined) {
    const judge = input.judge;
    if (!judge || typeof judge !== 'object' || Array.isArray(judge)) throw new Error('judge inválido');
    for (const key of Object.keys(judge)) if (!['requirements', 'model', 'variant', 'budget'].includes(key)) throw new Error(`Campo de judge desconocido: ${key}`);
    const requirements = judge.requirements === undefined ? [] : judge.requirements;
    if (!Array.isArray(requirements) || requirements.length > 20 || requirements.some(item => typeof item !== 'string' || !item.trim() || item.trim().length > 2000)) throw new Error('judge.requirements requiere hasta 20 strings no vacíos de hasta 2000 caracteres');
    const trimmed = requirements.map(item => item.trim());
    if (new Set(trimmed).size !== trimmed.length) throw new Error('judge.requirements no admite duplicados');
    if (judge.model !== undefined && (typeof judge.model !== 'string' || !/^[^/]+\/.+$/.test(judge.model))) throw new Error('judge.model requiere proveedor/modelo');
    if (judge.variant !== undefined && (typeof judge.variant !== 'string' || !judge.variant.trim())) throw new Error('judge.variant requiere un string no vacío');
    const budget = judge.budget === undefined ? {} : judge.budget;
    if (!budget || typeof budget !== 'object' || Array.isArray(budget)) throw new Error('judge.budget inválido');
    for (const key of Object.keys(budget)) if (!['timeoutMs', 'maxTurns', 'maxTools', 'maxTokens'].includes(key)) throw new Error(`Límite de judge desconocido: ${key}`);
    result.judge = { requirements: trimmed, budget: {
      timeoutMs: positive(budget.timeoutMs === undefined ? 180000 : budget.timeoutMs, 'judge.timeoutMs', 900000),
      maxTurns: positive(budget.maxTurns === undefined ? 12 : budget.maxTurns, 'judge.maxTurns', 50),
      // maxTools es opcional y no se normaliza con default: los contratos históricos no cambian; el judge aplica JUDGE_MAX_TOOLS.
      ...(budget.maxTools !== undefined ? { maxTools: positive(budget.maxTools, 'judge.maxTools', 500) } : {}),
      ...(budget.maxTokens !== undefined ? { maxTokens: positive(budget.maxTokens, 'judge.maxTokens', 100000000) } : {}),
    }, ...(judge.model !== undefined ? { model: judge.model } : {}), ...(judge.variant !== undefined ? { variant: judge.variant } : {}) };
  }
  if (input.shell !== undefined) {
    const shell = input.shell;
    if (input.lane !== 'direct') throw new Error('shell requiere un contrato direct');
    if (!shell || typeof shell !== 'object' || Array.isArray(shell)) throw new Error('shell inválido');
    for (const key of Object.keys(shell)) if (key !== 'commands') throw new Error(`Campo shell desconocido: ${key}`);
    if (!Array.isArray(shell.commands) || shell.commands.length < 1 || shell.commands.length > 32 ||
      Array.from(shell.commands).some(command => typeof command !== 'string' || !command.trim() || command.includes('\0') || Buffer.byteLength(command) > 8192) ||
      shell.commands.reduce((bytes, command) => bytes + Buffer.byteLength(command), 0) > 65536) {
      throw new Error('shell.commands requiere 1–32 strings no vacíos, sin NUL, de hasta 8192 bytes cada uno y 65536 bytes en total');
    }
    result.shell = { commands: [...shell.commands] };
  }
  if (input.git !== undefined) {
    const g = input.git;
    if (input.lane !== 'direct' || !g || typeof g !== 'object' || Array.isArray(g)) throw new Error('git requiere un contrato direct');
    for (const key of Object.keys(g)) if (!['message', 'merge'].includes(key)) throw new Error(`Campo Git desconocido: ${key}`);
    if (typeof g.message !== 'string' || !g.message.trim() || g.message.includes('\0')) throw new Error('git.message requiere el mensaje autorizado del commit');
    if (g.merge !== undefined && (typeof g.merge !== 'string' || !/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(g.merge))) throw new Error('git.merge requiere un SHA completo e inmutable');
    result.git = { message: g.message, ...(g.merge ? { merge: g.merge } : {}) };
  }
  return result;
}

export const LINT_LIMITS = { goalChars: 1500, maxTokens: 1000000 };

export async function lintContract(input, normalized = contract(input)) {
  const errors = [], warnings = [];
  try {
    const files = judgeRequiredFiles(await judgePolicy(normalized.workspace), normalized.scope);
    if (!normalized.judge && files.length) errors.push(`judge obligatorio por política (phantom.policy.json): ${files.join(', ')}`);
    const risk = normalized.classification?.risk;
    if (files.length && risk && risk !== 'high') errors.push(`classification.risk ${risk} insuficiente: el alcance toca rutas judgeRequired (${files.join(', ')}) y el piso es riesgo alto`);
  } catch (error) { errors.push(error.message); }
  const inspect = async (raw, spec, prefix = '') => {
    const error = message => errors.push(`${prefix}${message}`);
    const warn = message => warnings.push(`${prefix}${message}`);
    for (const file of spec.scope) {
      try {
        // Un único error por entrada: el directorio se reporta aquí y no se vuelve a evaluar abajo.
        if ((await stat(path.resolve(normalized.workspace, file))).isDirectory()) { error(`scope ${file}: se requiere un archivo exacto, no un directorio`); continue; }
      } catch (failure) {
        if (!['ENOENT', 'ENOTDIR'].includes(failure.code)) throw failure;
      }
      try {
        const { absolute } = await boundedPath(normalized.workspace, file, { write: true });
        try {
          const kind = await stat(absolute);
          if (!kind.isFile()) {
            error(`scope ${file}: se requiere un archivo exacto, no un directorio u otro tipo; declara sus archivos individuales`);
            continue;
          }
        } catch (failure) { if (failure.code !== 'ENOENT') throw failure; }
      } catch (failure) {
        error(failure.code === 'ENOTDIR'
          ? `scope ${file}: un componente padre no es un directorio` : `scope ${file}: ${failure.message}`);
      }
    }
    for (const [i, check] of spec.checks.entries()) {
      for (const arg of check.argv.slice(1)) {
        if (!path.isAbsolute(arg)) continue;
        const relative = path.relative(normalized.workspace, arg);
        if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
          error(`check ${check.name}: ruta absoluta fuera del workspace: ${arg}; los checks deben vivir en el repo y poder protegerse`);
        }
      }
      const [command, ...args] = check.argv;
      const tests = isNodeTest(check.argv) || /^(npm)(\.cmd|\.exe)?$/i.test(path.basename(command)) &&
        (args[0] === 'test' || args[0] === 'run' && args[1]?.startsWith('test'));
      if (tests && raw.checks?.[i]?.timeoutMs === undefined) warn(`check ${check.name}: tests sin timeoutMs explícito (default 30 s)`);
    }
    if (spec.lane === 'coordinated' && !spec.coordination?.children?.length) warn('card sin plan de hijos: un solo agente ejecutará todo el alcance');
    if (spec.scope.length > 10 && raw.budget === undefined) warn('scope de más de 10 archivos sin budget explícito');
    if (spec.scope.length > 5 && spec.budget.maxRepairs === 0) warn('maxRepairs 0 con más de 5 archivos en scope');
  };
  await inspect(input, normalized);
  // Admisión previa: hashes, rutas y límites de cuerpos; el coordinador repite la lectura contra su snapshot base.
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
    const raw = input.coordination.children.find(item => item.key === child.key);
    await inspect(raw, child, `${child.key}: `);
  }
  // Avisos de coste: solo warnings; el nombre del hijo va en el texto (sin prefijo) para no mezclarse con los avisos por hijo existentes.
  const children = normalized.coordination?.children ?? [];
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
