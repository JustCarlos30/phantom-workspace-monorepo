import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const reporter = fileURLToPath(new URL('../integrations/node-test/reporter.mjs', import.meta.url));

export function isNodeTest(argv) {
  if (!Array.isArray(argv) || !/^(node|nodejs)(\.exe)?$/i.test(path.basename(argv[0] ?? ''))) return false;
  const end = argv.indexOf('--');
  return argv.slice(1, end === -1 ? undefined : end).includes('--test');
}

// `npm test` o `npm run X` sin argumentos extra: candidato a resolverse a su `node --test` (ver nodeTestScript).
export function isNpmScript(argv) {
  if (!Array.isArray(argv) || !/^npm(\.cmd)?$/i.test(path.basename(argv[0] ?? ''))) return false;
  return argv.length === 2 && argv[1] === 'test' || argv.length === 3 && ['run', 'run-script'].includes(argv[1]) && /^[\w:.-]+$/.test(argv[2]);
}

// Si el script de npm es un `node --test …` simple (sin hooks pre/post, sin shell: &&, |, ;, $, redirecciones,
// comillas parciales), devuelve su argv para poder reducirlo a los tests afectados; si no, null y corre tal cual.
export function nodeTestScript(cwd, argv) {
  if (!isNpmScript(argv)) return null;
  let manifest; try { manifest = JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8')); } catch { return null; }
  const name = argv[1] === 'test' ? 'test' : argv[2], scripts = manifest?.scripts ?? {}, script = scripts[name];
  if (typeof script !== 'string' || scripts[`pre${name}`] !== undefined || scripts[`post${name}`] !== undefined) return null;
  if (/[&|;$`<>()\\\n]/.test(script)) return null;
  const tokens = script.trim().split(/\s+/).map(token => /^(['"])[^'"]*\1$/.test(token) ? token.slice(1, -1) : token);
  if (tokens.some(token => /['"]/.test(token))) return null;
  return isNodeTest(tokens) ? tokens : null;
}

export function checkedArgv(argv) {
  if (!isNodeTest(argv)) return argv;
  const args = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--') { args.push(...argv.slice(i)); break; }
    if (/^--test-reporter(?:-destination)?$/.test(argv[i])) { i++; continue; }
    if (/^--test-reporter(?:-destination)?=/.test(argv[i])) continue;
    args.push(argv[i]);
  }
  return [argv[0], `--test-reporter=${reporter}`, ...args];
}

export function testEvidence(stdout, minPassedTests = 1) {
  const summaries = [];
  for (const line of stdout.split('\n').filter(Boolean)) {
    let event;
    try { event = JSON.parse(line); } catch { return { passed: false, error: 'invalid_test_report' }; }
    if (event.type === 'test:summary') summaries.push(event.data);
  }
  const final = summaries.findLast(s => !s.file);
  const files = summaries.filter(s => s.file);
  if (!final || !files.length) return { passed: false, error: 'missing_test_report' };
  const counts = { tests: 0, passed: 0, failed: 0, cancelled: 0, skipped: 0, todo: 0 };
  for (const summary of files) {
    for (const key of Object.keys(counts)) {
      const value = summary.counts?.[key];
      if (!Number.isSafeInteger(value) || value < 0) return { passed: false, error: 'invalid_test_report' };
      counts[key] += value;
    }
  }
  // La síntesis global de Node puede contar un archivo vacío como prueba pasada.
  // Las síntesis por archivo conservan el número de pruebas realmente ejecutadas.
  const error = !final.success || files.some(s => !s.success) || counts.failed || counts.cancelled
    ? 'test_failures'
    : counts.passed < minPassedTests || counts.tests === 0 ? 'insufficient_passing_tests' : null;
  return { format: 'node-test-events', passed: !error, error, minPassedTests, counts, files: files.map(s => ({ file: s.file, counts: s.counts, success: s.success })) };
}
