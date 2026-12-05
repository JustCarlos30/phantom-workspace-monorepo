import { mkdir, cp, readFile, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { brief, criteria, scope } from '../ablation/protocol.mjs';
import { contract } from '../../src/contract.mjs';
import { hash } from '../../src/workspace.mjs';
import { responsePolicy } from '../../src/communication.mjs';

export { scope };
export const project = fileURLToPath(new URL('../../', import.meta.url));
export const variants = ['native', 'direct', 'coordinated'];
export const budget = { timeoutMs: 300000, maxTurns: 18, maxTools: 50, maxRepairs: 0 };
export const expected = { regression: 2, acceptance: 17, holdout: 4, edges: 4 };
const template = path.join(project, 'evaluations/catalog/repo');
export const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
export const load = async file => JSON.parse(await readFile(file, 'utf8'));

export async function fingerprints() {
  const names = ['scripts/compare-efficiency.mjs', 'package.json'];
  for (const directory of ['src', 'integrations/opencode', 'integrations/node-test', 'evaluations/efficiency']) {
    for (const name of await readdir(path.join(project, directory))) if (name.endsWith('.mjs')) names.push(`${directory}/${name}`);
  }
  const result = {};
  for (const name of names.sort()) result[name] = hash(await readFile(path.join(project, name)));
  return result;
}

export async function prepareSeed(root) {
  await mkdir(root);
  await cp(path.join(template, 'packages'), path.join(root, 'packages'), { recursive: true });
  await cp(path.join(template, 'notes'), path.join(root, 'notes'), { recursive: true });
  await json(path.join(root, 'package.json'), { name: 'catalog-efficiency', private: true, type: 'module' });
  const git = args => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_DATE: '2026-11-10T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-10T00:00:00Z' } });
  git(['init', '--quiet']); git(['add', '.']);
  git(['-c', 'user.name=Phantom benchmark', '-c', 'user.email=benchmark@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Frozen catalog fixture']);
}

export async function prepareOracle(oracle) {
  await mkdir(oracle);
  await cp(path.join(template, 'test/data.mjs'), path.join(oracle, 'data.mjs'));
  for (const name of ['regression', 'acceptance']) {
    const source = await readFile(path.join(template, `test/${name}.test.mjs`), 'utf8');
    const adapted = source.replace(/import\s+\{([^}]+)\}\s+from\s+['"]\.\.\/(packages\/[^'"]+)['"];?/g,
      (_, imports, file) => `const {${imports}} = await import(pathToFileURL(path.join(process.cwd(), ${JSON.stringify(file)})));`);
    if (adapted.includes("'../packages/")) throw new Error('Oráculo sin adaptar');
    await writeFile(path.join(oracle, `${name}.test.mjs`), `import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\n${adapted}`);
  }
  for (const [source, name] of [['holdout.test.mjs', 'holdout'], ['posthoc-robustness.test.mjs', 'edges']]) {
    const original = await readFile(path.join(project, 'evaluations/catalog', source), 'utf8');
    const adapted = original.replace('const root = process.env.PHANTOM_EVAL_REPO;', 'const root = process.cwd();');
    if (adapted === original) throw new Error('Oráculo sin raíz de worktree');
    await writeFile(path.join(oracle, `${name}.test.mjs`), adapted);
  }
  return oracleHashes(oracle);
}

export async function oracleHashes(oracle) {
  const result = {};
  for (const name of (await readdir(oracle)).sort()) result[name] = hash(await readFile(path.join(oracle, name)));
  return result;
}

export async function functionalGoal() {
  const functional = await readFile(path.join(template, 'REQUIREMENTS.md'), 'utf8');
  return [brief, functional, criteria].join('\n\n');
}

export function trialContract(root, oracle, goal, variant) {
  const makeCheck = (name, pattern, minPassedTests = expected[name], kind = 'acceptance') => ({
    name: pattern ? `${name}:${pattern}` : name, kind,
    argv: [process.execPath, '--test', ...(pattern ? ['--test-name-pattern', pattern] : []), path.join(oracle, `${name}.test.mjs`)],
    timeoutMs: 20000, minPassedTests, protect: ['package.json', 'notes/personal.txt'],
  });
  const spec = { goal, lane: variant === 'coordinated' ? 'coordinated' : 'direct', workspace: root, scope,
    checks: Object.keys(expected).map(name => makeCheck(name, null, expected[name], name === 'regression' ? 'regression' : 'acceptance')), budget };
  if (variant === 'coordinated') spec.coordination = { maxConcurrency: 2, children: [
    { key: 'api', goal: `${goal}\n\nUNIDAD ASIGNADA: implementar únicamente errores compartidos, cursor, consulta y API. El otro hijo implementa el cliente según esta misma interfaz.`,
      scope: scope.filter(file => !file.includes('/client/')), budget,
      checks: [makeCheck('regression', null, 2, 'regression'), makeCheck('acceptance', '^(filtros normalizados|paginación completa|consulta vacía|límites y tipos|cursor |API:)', 9), makeCheck('edges', '^(type |un cursor)', 2), makeCheck('holdout', '^holdout: 137', 1)] },
    { key: 'client', goal: `${goal}\n\nUNIDAD ASIGNADA: implementar únicamente el cliente. La interfaz API y CatalogError están fijadas arriba; usa fetch inyectado y no dependas de la implementación incompleta de la API.`,
      scope: scope.filter(file => file.includes('/client/')), budget,
      checks: [makeCheck('acceptance', '^cliente (?!recorre la API completa)', 7), makeCheck('edges', '^(un abort|una caída)', 2), makeCheck('holdout', '^holdout: (abortar|una segunda)', 2)] },
  ] };
  return contract(spec);
}

export function nativePrompt(spec) {
  return `${spec.goal}\n\nALCANCE AUTORIZADO: ${spec.scope.join(', ')}. Conserva todo archivo ajeno a ese alcance, el índice y HEAD.\nUsa lecturas dirigidas y edit/apply_patch para archivos existentes. No delegues, no ejecutes shell ni consultes archivos externos. Los checks los ejecuta el evaluador después de tu entrega; no se solicitan reparaciones posteriores.\nPresupuesto: ${spec.budget.timeoutMs / 1000} s, ${spec.budget.maxTurns} turnos y ${spec.budget.maxTools} herramientas.\n${responsePolicy()}`;
}

export function summarizeUsage(reports) {
  const sum = read => reports.length && reports.every(r => Number.isFinite(read(r))) ? reports.reduce((n, r) => n + read(r), 0) : null;
  return { total: sum(r => r.tokens?.total), input: sum(r => r.tokens?.input), output: sum(r => r.tokens?.output), reasoning: sum(r => r.tokens?.reasoning), cacheRead: sum(r => r.tokens?.cache?.read), cacheWrite: sum(r => r.tokens?.cache?.write), engineReportedCost: sum(r => r.cost) };
}

export function summarizeResults(rows) {
  return variants.map(variant => {
    const selected = rows.filter(r => r.variant === variant), successful = selected.filter(r => r.qualified);
    const total = read => selected.length && selected.every(r => Number.isFinite(read(r))) ? selected.reduce((sum, row) => sum + read(row), 0) : null;
    const seconds = total(r => r.verifiedMs / 1000), tokens = total(r => r.tokens.total);
    return { variant, attempts: selected.length, accepted: successful.length,
      meanVerifiedSeconds: seconds === null ? null : seconds / selected.length,
      secondsRange: selected.length && selected.every(r => Number.isFinite(r.verifiedMs)) ? [Math.min(...selected.map(r => r.verifiedMs / 1000)), Math.max(...selected.map(r => r.verifiedMs / 1000))] : null,
      meanTokens: tokens === null ? null : tokens / selected.length, totalTokens: tokens,
      meanInput: total(r => r.tokens.input) === null ? null : total(r => r.tokens.input) / selected.length,
      meanOutput: total(r => r.tokens.output) === null ? null : total(r => r.tokens.output) / selected.length,
      meanCacheRead: total(r => r.tokens.cacheRead) === null ? null : total(r => r.tokens.cacheRead) / selected.length,
      meanModelMessages: total(r => r.assistantMessages) === null ? null : total(r => r.assistantMessages) / selected.length,
      meanToolCalls: total(r => r.toolCalls) === null ? null : total(r => r.toolCalls) / selected.length,
      tokensPerAccepted: tokens !== null && successful.length ? tokens / successful.length : null,
      secondsPerAccepted: seconds !== null && successful.length ? seconds / successful.length : null,
      engineReportedCost: total(r => r.tokens.engineReportedCost), monetaryCharge: null,
    };
  });
}
