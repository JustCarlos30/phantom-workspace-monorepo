import path from 'node:path';
import { fileURLToPath } from 'node:url';

const reporter = fileURLToPath(new URL('../integrations/node-test/reporter.mjs', import.meta.url));

export function isNodeTest(argv) {
  if (!Array.isArray(argv) || !/^(node|nodejs)(\.exe)?$/i.test(path.basename(argv[0] ?? ''))) return false;
  const end = argv.indexOf('--');
  return argv.slice(1, end === -1 ? undefined : end).includes('--test');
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
