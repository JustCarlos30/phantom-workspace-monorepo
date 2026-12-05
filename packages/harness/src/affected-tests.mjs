import { readFileSync, statSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const EXTENSIONS = ['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx'];
const SPECIFIERS = [
  /\b(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/g,
];
const VALUE_FLAGS = new Set(['--test-name-pattern', '--test-skip-pattern', '--test-concurrency', '--test-timeout',
  '--test-reporter', '--test-reporter-destination', '--import', '--require', '-r', '--env-file', '--experimental-test-isolation']);

const kind = file => { try { const s = statSync(file); return s.isDirectory() ? 'dir' : s.isFile() ? 'file' : null; } catch { return null; } };
const posix = file => file.split(path.sep).join('/');

function resolveImport(from, specifier) {
  const base = path.resolve(path.dirname(from), specifier);
  const candidates = [base, ...EXTENSIONS.map(e => base + e), ...EXTENSIONS.map(e => path.join(base, `index${e}`))];
  return candidates.find(candidate => kind(candidate) === 'file') ?? null;
}

function dependencies(file) {
  let source;
  try { source = readFileSync(file, 'utf8'); } catch { return []; }
  const found = [];
  for (const pattern of SPECIFIERS) {
    for (const match of source.matchAll(pattern)) {
      if (!match[1].startsWith('.')) continue;
      const resolved = resolveImport(file, match[1]);
      if (resolved) found.push(resolved);
    }
  }
  return found;
}

// Devuelve los tests (rutas relativas a root) que están en el scope o lo importan
// transitivamente; null si algún archivo del scope no es JS/TS analizable.
export function affectedTests(root, testFiles, scope) {
  const entries = [];
  for (const item of scope) {
    const absolute = path.resolve(root, item);
    if (kind(absolute) === 'dir') entries.push({ prefix: `${posix(path.relative(root, absolute))}/` });
    else if (SOURCE.test(item)) entries.push({ file: posix(path.relative(root, absolute)) });
    else return null;
  }
  const hit = relative => entries.some(e => e.file ? e.file === relative : relative.startsWith(e.prefix));
  return testFiles.filter(test => {
    const seen = new Set(), queue = [path.resolve(root, test)];
    while (queue.length) {
      const file = queue.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      if (hit(posix(path.relative(root, file)))) return true;
      queue.push(...dependencies(file));
    }
    return false;
  });
}

// Reduce un argv `node --test ...` a los tests afectados; ante cualquier duda conserva el argv completo.
export async function reduceNodeTestArgv(root, cwd, argv, scope) {
  const full = (files = [], total = files.length) => ({ argv, reduced: false, files, total });
  if (argv.includes('--')) return full();
  const flags = [], patterns = [];
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('-')) { flags.push(arg); if (VALUE_FLAGS.has(arg) && i + 1 < argv.length) flags.push(argv[++i]); }
    else patterns.push(arg);
  }
  const tests = new Set();
  for (const pattern of patterns) {
    for await (const match of glob(pattern, { cwd })) {
      const absolute = path.resolve(cwd, match);
      if (kind(absolute) === 'file') tests.add(posix(path.relative(root, absolute)));
    }
  }
  const all = [...tests].sort();
  if (!all.length) return full();
  const affected = affectedTests(root, all, scope);
  if (!affected?.length) return full(all);
  return { argv: [argv[0], ...flags, ...affected.map(test => path.relative(cwd, path.resolve(root, test)))],
    reduced: affected.length < all.length, files: affected, total: all.length };
}
