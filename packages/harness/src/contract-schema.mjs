import path from 'node:path';
import { isNodeTest, isNpmScript } from './test-report.mjs';
import { skillRequirements } from './skill-format.mjs';
import { normalizeContext } from './delegation-context.mjs';
import { TASK_LANES } from './task-vocabulary.mjs';
import { relativeFile } from './path-rules.mjs';
import { CLAUDE_EFFORTS } from './claude-code.mjs';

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

// Escalera de modelos resuelta al crear el contrato (phantom.models.json). El runtime aún no la consume:
// aquí solo se valida con los mismos topes que el archivo de modelos para que viaje intacta a los hijos.
export const ESCALATION_TRIGGERS = Object.freeze(['checks_exhausted', 'judge_rejected']);
export const ESCALATION_CARRY = Object.freeze(['patch', 'reset']);
export const ESCALATION_MAX_RUNGS = 8;
const clientOf = model => model.startsWith('claude-code/') ? 'claude-code' : 'opencode';

function normalizeEscalation(value, { model, variant }) {
  const fail = message => { throw new Error(`escalation: ${message}`); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('se requiere un objeto');
  for (const key of Object.keys(value)) if (!['ladder', 'maxSteps', 'roundsPerStep', 'on', 'carry'].includes(key)) fail(`campo desconocido: ${key}`);
  if (!Array.isArray(value.ladder) || !value.ladder.length || value.ladder.length > ESCALATION_MAX_RUNGS) fail(`ladder requiere de 1 a ${ESCALATION_MAX_RUNGS} peldaños`);
  const ladder = value.ladder.map((rung, i) => {
    if (!rung || typeof rung !== 'object' || Array.isArray(rung)) fail(`ladder[${i}] inválido`);
    for (const key of Object.keys(rung)) if (!['model', 'variant', 'tier'].includes(key)) fail(`ladder[${i}]: campo desconocido: ${key}`);
    if (typeof rung.model !== 'string' || !/^[^/]+\/.+$/.test(rung.model)) fail(`ladder[${i}].model requiere proveedor/modelo`);
    if (rung.variant !== undefined && (typeof rung.variant !== 'string' || !rung.variant.trim())) fail(`ladder[${i}].variant requiere un string no vacío`);
    if (rung.variant !== undefined && rung.model.startsWith('claude-code/') && !CLAUDE_EFFORTS.includes(rung.variant)) fail(`ladder[${i}].variant para ${rung.model} debe ser ${CLAUDE_EFFORTS.join('|')}`);
    if (!Number.isSafeInteger(rung.tier) || rung.tier < 1) fail(`ladder[${i}].tier requiere un entero >= 1`);
    return { model: rung.model, ...(rung.variant !== undefined ? { variant: rung.variant } : {}), tier: rung.tier };
  });
  ladder.forEach((rung, i) => {
    if (i && clientOf(rung.model) !== clientOf(ladder[0].model)) fail(`ladder[${i}].model usa otro cliente que ladder[0]; el escalado ocurre dentro de la misma sesión`);
    if (i && rung.tier < ladder[i - 1].tier) fail(`ladder[${i}].tier decrece respecto al peldaño anterior`);
  });
  if (ladder[0].model !== model || ladder[0].variant !== variant) fail(`ladder[0] (${ladder[0].model}${ladder[0].variant ? `:${ladder[0].variant}` : ''}) debe coincidir con model/variant del contrato (${model ?? 'sin model'}${variant ? `:${variant}` : ''})`);
  if (!Number.isSafeInteger(value.maxSteps) || value.maxSteps < 0 || value.maxSteps > 2) fail('maxSteps requiere un entero entre 0 y 2');
  if (value.maxSteps > ladder.length - 1) fail(`maxSteps (${value.maxSteps}) supera los peldaños disponibles por encima de ladder[0] (${ladder.length - 1})`);
  if (!Number.isSafeInteger(value.roundsPerStep) || value.roundsPerStep < 1 || value.roundsPerStep > 2) fail('roundsPerStep requiere un entero entre 1 y 2');
  if (!Array.isArray(value.on) || value.on.some(item => !ESCALATION_TRIGGERS.includes(item)) || new Set(value.on).size !== value.on.length) fail(`on requiere un subconjunto sin repetir de ${ESCALATION_TRIGGERS.join('|')}`);
  if (!ESCALATION_CARRY.includes(value.carry)) fail(`carry debe ser ${ESCALATION_CARRY.join('|')}`);
  return { ladder, maxSteps: value.maxSteps, roundsPerStep: value.roundsPerStep, on: [...value.on], carry: value.carry };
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

// Perfil de tarea (README "Perfil de tarea"): abstract|spec y, al resolverlo, por qué vía y con qué razones.
// `profile` solo (p. ej. "abstract" en un contrato de create) es una declaración del operador.
function normalizeProfileDecision(value) {
  const fail = message => { throw new Error(`profileDecision: ${message}`); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('se requiere un objeto');
  for (const key of Object.keys(value)) if (!['via', 'reasons', 'score', 'classifier'].includes(key)) fail(`campo desconocido: ${key}`);
  if (!['declared', 'signals', 'classifier', 'default'].includes(value.via)) fail('via debe ser declared, signals, classifier o default');
  if (!Array.isArray(value.reasons) || value.reasons.length < 1 || value.reasons.length > 8 || value.reasons.some(item => typeof item !== 'string' || !item.trim() || item.trim().length > 500)) fail('reasons requiere de 1 a 8 strings no vacíos de hasta 500 caracteres');
  if (value.score !== undefined && (typeof value.score !== 'number' || !Number.isFinite(value.score) || value.score < 0 || value.score > 1)) fail('score requiere un número entre 0 y 1');
  let classifier;
  if (value.classifier !== undefined) {
    const c = value.classifier;
    if (!c || typeof c !== 'object' || Array.isArray(c)) fail('classifier requiere un objeto');
    for (const key of Object.keys(c)) if (!['taskId', 'runId', 'model', 'outcome'].includes(key)) fail(`classifier: campo desconocido: ${key}`);
    for (const key of ['taskId', 'model']) if (typeof c[key] !== 'string' || !c[key]) fail(`classifier.${key} requiere un string`);
    if (c.runId !== null && c.runId !== undefined && (typeof c.runId !== 'string' || !c.runId)) fail('classifier.runId requiere un string o null');
    if (!['scored', 'invalid', 'failed'].includes(c.outcome)) fail('classifier.outcome debe ser scored, invalid o failed');
    classifier = { taskId: c.taskId, runId: c.runId ?? null, model: c.model, outcome: c.outcome };
  }
  return { via: value.via, reasons: value.reasons.map(item => item.trim()), ...(value.score !== undefined ? { score: value.score } : {}), ...(classifier ? { classifier } : {}) };
}

// Check visual (README "Verificación visual"): el argv escribe PNG en `screenshots`, rutas exactas del workspace ignoradas
// por Git, fuera del scope y con extensión .png. `baseline: true` pide también la captura del árbol base (preflight).
function normalizeVisual(check, scope) {
  const fail = message => { throw new Error(`check visual ${check.name}: ${message}`); };
  if (check.minNewPassedTests !== undefined || check.affected === true) fail('no admite minNewPassedTests ni affected');
  if (!Array.isArray(check.screenshots) || !check.screenshots.length || check.screenshots.length > 8) fail('screenshots requiere de 1 a 8 rutas relativas');
  const screenshots = check.screenshots.map(file => {
    relativeFile(file);
    if (!/\.png$/i.test(file) || /\.baseline\.png$/i.test(file)) fail(`la captura ${file} debe terminar en .png (y no en .baseline.png, reservado a la base)`);
    if (scope.some(entry => file === entry || file.startsWith(`${entry}/`) || entry.startsWith(`${file}/`))) fail(`la captura ${file} no puede estar en el scope`);
    return file;
  });
  if (new Set(screenshots).size !== screenshots.length) fail('screenshots no admite duplicados');
  if (check.baseline !== undefined && typeof check.baseline !== 'boolean') fail('baseline debe ser booleano');
  return { screenshots, ...(check.baseline ? { baseline: true } : {}) };
}

// judge.cascade (lo escribe phantom.models.json): judge barato `first` antes del judge del contrato. Solo direct y coordinated.
function normalizeCascade(value, lane) {
  const fail = message => { throw new Error(`judge.cascade: ${message}`); };
  if (!['direct', 'coordinated'].includes(lane)) fail('solo se admite en direct y coordinated');
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('se requiere { first: { model, variant?, tier? } }');
  for (const key of Object.keys(value)) if (key !== 'first') fail(`campo desconocido: ${key}`);
  const first = value.first;
  if (!first || typeof first !== 'object' || Array.isArray(first)) fail('first requiere un objeto');
  for (const key of Object.keys(first)) if (!['model', 'variant', 'tier'].includes(key)) fail(`first: campo desconocido: ${key}`);
  if (typeof first.model !== 'string' || !/^[^/]+\/.+$/.test(first.model)) fail('first.model requiere proveedor/modelo');
  if (first.variant !== undefined && (typeof first.variant !== 'string' || !first.variant.trim())) fail('first.variant requiere un string no vacío');
  if (first.variant !== undefined && first.model.startsWith('claude-code/') && !CLAUDE_EFFORTS.includes(first.variant)) fail(`first.variant para ${first.model} debe ser ${CLAUDE_EFFORTS.join('|')}`);
  if (first.tier !== undefined && (!Number.isSafeInteger(first.tier) || first.tier < 1)) fail('first.tier requiere un entero >= 1');
  return { first: { model: first.model, ...(first.variant !== undefined ? { variant: first.variant } : {}), ...(first.tier !== undefined ? { tier: first.tier } : {}) } };
}

export function contract(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Contrato inválido');
  const allowed = ['goal', 'lane', 'workspace', 'scope', 'checks', 'budget', 'dependencies', 'skills', 'coordination', 'git', 'judge', 'shell', 'model', 'variant', 'escalation', 'classification', 'readScope', 'profile', 'profileDecision'];
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new Error(`Campo de contrato desconocido: ${key}`);
  if (typeof input.goal !== 'string' || !input.goal.trim()) throw new Error('Falta el objetivo');
  if (!TASK_LANES.includes(input.lane)) throw new Error('Carril: inspect, direct, coordinated o live');
  const liveJudged = input.lane === 'live' && ['medium', 'high'].includes(input.classification?.risk);
  if (input.lane === 'live') for (const key of ['judge', 'git', 'shell', 'coordination', 'dependencies', 'skills', 'model', 'variant', 'escalation']) if (input[key] !== undefined && !(liveJudged && ['judge', 'model'].includes(key))) throw new Error(`El carril live no admite ${key}${key === 'judge' || key === 'model' ? ' sin classification.risk medium o high' : ''}`);
  if (input.judge !== undefined && input.lane !== 'direct' && !liveJudged && (input.lane !== 'coordinated' || !input.coordination)) throw new Error('judge requiere una card con plan coordination o una tarea direct');
  if (input.lane === 'direct' && input.judge !== undefined && input.git !== undefined) throw new Error('judge no se combina con git en una tarea direct');
  if (typeof input.workspace !== 'string' || !path.isAbsolute(input.workspace)) throw new Error('workspace debe ser una ruta absoluta');
  const scope = [...new Set((input.scope ?? []).map(relativeFile))];
  if (input.lane === 'inspect' && scope.length) throw new Error('La inspección no tiene alcance de escritura');
  if (input.lane !== 'inspect' && !scope.length) throw new Error('Falta el alcance de escritura');
  const checks = (input.checks ?? []).map((check, i) => {
    for (const key of Object.keys(check)) if (!['name', 'kind', 'argv', 'cwd', 'protect', 'timeoutMs', 'minPassedTests', 'minNewPassedTests', 'affected', 'affectedScope', 'screenshots', 'baseline'].includes(key)) throw new Error(`Campo de check desconocido: ${key}`);
    if (!check.name || !Array.isArray(check.argv) || !check.argv.length || check.argv.some(a => typeof a !== 'string' || a.includes('\0'))) {
      throw new Error(`Check ${i}: se requieren name y argv`);
    }
    const kind = check.kind ?? 'acceptance';
    if (!['acceptance', 'regression', 'visual'].includes(kind)) throw new Error('Check kind: acceptance, regression o visual');
    if (kind !== 'visual' && (check.screenshots !== undefined || check.baseline !== undefined)) throw new Error(`Check ${check.name}: screenshots y baseline requieren kind "visual"`);
    const visual = kind === 'visual' ? normalizeVisual(check, scope) : null;
    const cwd = check.cwd ?? '.';
    if (cwd !== '.') relativeFile(cwd);
    if (check.minPassedTests !== undefined && !isNodeTest(check.argv)) throw new Error('minPassedTests requiere ejecutar node --test directamente');
    if (check.minNewPassedTests !== undefined && !isNodeTest(check.argv)) throw new Error('minNewPassedTests requiere ejecutar node --test directamente');
    if (check.affected !== undefined && typeof check.affected !== 'boolean') throw new Error('check.affected debe ser booleano');
    if (check.affected && !isNodeTest(check.argv) && !isNpmScript(check.argv)) throw new Error('affected requiere node --test, npm test o npm run SCRIPT');
    // Por defecto los tests se reducen a los que tocan el scope; affected: false fuerza la suite completa.
    const affected = check.affected ?? (isNodeTest(check.argv) || isNpmScript(check.argv));
    return { name: check.name, kind, argv: check.argv, ...(visual ?? {}),
      ...(affected && !visual ? { affected: true, affectedScope: scope } : {}), cwd, protect: (check.protect ?? []).map(relativeFile), timeoutMs: positive(check.timeoutMs ?? 30000, 'check.timeoutMs', 300000),
      ...(isNodeTest(check.argv) ? { minPassedTests: positive(check.minPassedTests ?? 1, 'check.minPassedTests', 1000000) } : {}),
      ...(check.minNewPassedTests !== undefined ? { minNewPassedTests: positive(check.minNewPassedTests, 'check.minNewPassedTests', Number.MAX_SAFE_INTEGER) } : {}),
    };
  });
  if (new Set(checks.map(c => c.name)).size !== checks.length) throw new Error('Los nombres de checks deben ser únicos');
  const screenshots = checks.flatMap(c => c.screenshots ?? []);
  if (new Set(screenshots).size !== screenshots.length) throw new Error('check visual: cada captura debe declararse una sola vez entre los checks');
  if (input.lane === 'direct' && !checks.length) throw new Error('Un cambio directo requiere comprobaciones de aceptación');
  if (input.lane === 'inspect' && checks.length) throw new Error('La inspección usa herramientas de lectura; no ejecuta comandos');
  const protectedFiles = new Set(checks.flatMap(c => c.protect));
  for (const file of scope) {
    if ([...protectedFiles].some(protectedFile => file === protectedFile || file.startsWith(`${protectedFile}/`) || protectedFile.startsWith(`${file}/`)) || /(^|\/)(AGENTS\.md|phantom\.policy\.json|phantom\.models\.json)(\/|$)/.test(file)) throw new Error(`Archivo protegido dentro del alcance: ${file}`);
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
  if (input.escalation !== undefined && input.coordination !== undefined) throw new Error('escalation se declara por hijo; un padre con plan coordination no la admite');
  const variant = input.variant !== undefined ? input.variant.trim() : undefined;
  const escalation = input.escalation !== undefined ? normalizeEscalation(input.escalation, { model: input.model, variant }) : undefined;
  const ceiling = budgetCeiling(input.lane === 'coordinated' && input.coordination !== undefined);
  const result = {
    goal: input.goal.trim(), lane: input.lane, workspace: path.resolve(input.workspace), scope, checks,
    dependencies: [...new Set(dependencies)],
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(variant !== undefined ? { variant } : {}),
    ...(escalation ? { escalation } : {}),
    ...(input.skills !== undefined ? { skills: skillRequirements(input.skills) } : {}),
    budget: { timeoutMs: positive(b.timeoutMs ?? 180000, 'timeoutMs', 3600000), maxTurns: positive(b.maxTurns ?? 8, 'maxTurns', ceiling.maxTurns), maxTools: positive(b.maxTools ?? 40, 'maxTools', ceiling.maxTools), maxRepairs, ...(b.maxTokens !== undefined ? { maxTokens: positive(b.maxTokens, 'maxTokens', 100000000) } : {}) },
  };
  if (input.classification !== undefined) result.classification = normalizeClassification(input.classification);
  if (input.profile !== undefined || input.profileDecision !== undefined) {
    if (input.lane === 'live') throw new Error('El carril live no admite profile');
    if (!['abstract', 'spec'].includes(input.profile)) throw new Error('profile debe ser abstract o spec');
    result.profile = input.profile;
    if (input.profileDecision !== undefined) result.profileDecision = normalizeProfileDecision(input.profileDecision);
  }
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
    for (const key of Object.keys(plan)) if (!['children', 'maxConcurrency', 'failureMode', 'context', 'retryChildren'].includes(key)) throw new Error(`Campo de coordinación desconocido: ${key}`);
    // retryChildren: rondas de rechazo dirigido tras un judge_rejected que señala hijos (ver COORDINATION.md).
    let retryChildren;
    if (plan.retryChildren !== undefined) {
      if (input.judge === undefined) throw new Error('coordination.retryChildren requiere judge');
      if (!plan.retryChildren || typeof plan.retryChildren !== 'object' || Array.isArray(plan.retryChildren)) throw new Error('coordination.retryChildren requiere { maxRounds }');
      for (const key of Object.keys(plan.retryChildren)) if (key !== 'maxRounds') throw new Error(`Campo de coordination.retryChildren desconocido: ${key}`);
      retryChildren = { maxRounds: positive(plan.retryChildren.maxRounds ?? 1, 'coordination.retryChildren.maxRounds', 2) };
    }
    if (plan.failureMode !== undefined && !['fail-fast', 'continue-independent'].includes(plan.failureMode)) throw new Error('coordination.failureMode debe ser fail-fast o continue-independent');
    if (!Array.isArray(plan.children) || !plan.children.length || plan.children.length > MAX_CHILDREN) throw new Error(`La coordinación admite de 1 a ${MAX_CHILDREN} hijos directos`);
    const keys = new Set(), owners = new Map();
    const children = plan.children.map(child => {
      if (!child || typeof child !== 'object' || Array.isArray(child)) throw new Error('Contrato de hijo inválido');
      for (const key of Object.keys(child)) if (!['key', 'goal', 'scope', 'checks', 'budget', 'dependencies', 'skills', 'model', 'variant', 'escalation', 'readScope'].includes(key)) throw new Error(`Campo de hijo desconocido: ${key}`);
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
      ...(plan.context !== undefined ? { context: normalizeContext(plan.context, keys) } : {}), ...(retryChildren ? { retryChildren } : {}), children };
    // Sin límite explícito, el padre admite la capacidad local total de sus hijos; uno explícito es un tope global intencional.
    if (b.maxTurns === undefined) result.budget.maxTurns = positive(children.reduce((sum, c) => sum + c.budget.maxTurns, 0), 'maxTurns', ceiling.maxTurns);
    if (b.maxTools === undefined) result.budget.maxTools = positive(children.reduce((sum, c) => sum + c.budget.maxTools, 0), 'maxTools', ceiling.maxTools);
  }
  if (input.judge !== undefined) {
    const judge = input.judge;
    if (!judge || typeof judge !== 'object' || Array.isArray(judge)) throw new Error('judge inválido');
    for (const key of Object.keys(judge)) if (!['requirements', 'model', 'variant', 'budget', 'auto', 'cascade'].includes(key)) throw new Error(`Campo de judge desconocido: ${key}`);
    const cascade = judge.cascade === undefined ? undefined : normalizeCascade(judge.cascade, input.lane);
    // judge.auto: umbral del judge ligero proporcional (lo escribe phantom.models.json); solo en direct.
    let auto;
    if (judge.auto !== undefined) {
      if (input.lane !== 'direct') throw new Error('judge.auto solo se admite en un contrato direct');
      if (!judge.auto || typeof judge.auto !== 'object' || Array.isArray(judge.auto)) throw new Error('judge.auto requiere { minChangedLines, minFiles }');
      for (const key of Object.keys(judge.auto)) if (!['minChangedLines', 'minFiles'].includes(key)) throw new Error(`Campo de judge.auto desconocido: ${key}`);
      auto = { minChangedLines: positive(judge.auto.minChangedLines, 'judge.auto.minChangedLines', 100000), minFiles: positive(judge.auto.minFiles, 'judge.auto.minFiles', 100000) };
    }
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
    }, ...(judge.model !== undefined ? { model: judge.model } : {}), ...(judge.variant !== undefined ? { variant: judge.variant } : {}), ...(auto ? { auto } : {}), ...(cascade ? { cascade } : {}) };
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
