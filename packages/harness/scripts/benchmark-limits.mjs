#!/usr/bin/env node
// Mide la lectura de `limits` (limitsStatus) sobre transcripciones reales, sin modificarlas ni mostrar su contenido.
//   node scripts/benchmark-limits.mjs [--claude-dir D] [--codex-dir D] [--runs N] [--baseline RAIZ_DE_OTRO_HARNESS]
// Con --baseline compara tiempos y comprueba que el resultado es idéntico al de ese otro checkout del paquete.
import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { limitsStatus, limitsCache } from '../src/limits.mjs';
import { claudeLimitHits } from '../src/ledger-sources.mjs';

const { values } = parseArgs({ options: { 'claude-dir': { type: 'string' }, 'codex-dir': { type: 'string' }, runs: { type: 'string' }, baseline: { type: 'string' } } });
const claudeDir = path.resolve(values['claude-dir'] ?? path.join(homedir(), '.claude/projects'));
const codexDir = path.resolve(values['codex-dir'] ?? path.join(homedir(), '.codex/sessions'));
const runs = Math.max(1, Number(values.runs ?? 3));
const DAY = 86400000;

async function inventory(directory, now) {
  const total = { files: 0, bytes: 0, recentFiles: 0, recentBytes: 0 };
  const walk = async current => {
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const filename = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(filename);
      else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const stat = await fs.stat(filename);
        total.files++; total.bytes += stat.size;
        if (stat.mtimeMs >= now - 8 * DAY) { total.recentFiles++; total.recentBytes += stat.size; }
      }
    }
  };
  await walk(directory);
  return total;
}
const timed = async action => { const start = performance.now(); const value = await action(); return { ms: Math.round(performance.now() - start), value }; };
const range = samples => samples.length ? { min: Math.min(...samples), max: Math.max(...samples), samples } : null;

const now = Date.now();
const report = { measuredAt: new Date(now).toISOString(), node: process.version, runs,
  claude: await inventory(claudeDir, now), codex: await inventory(codexDir, now) };

let reference = null;
if (values.baseline) {
  const root = path.resolve(values.baseline);
  const old = await import(pathToFileURL(path.join(root, 'src/limits.mjs')));
  const oldSources = await import(pathToFileURL(path.join(root, 'src/ledger-sources.mjs')));
  const samples = [];
  for (let run = 0; run < runs; run++) { const result = await timed(() => old.limitsStatus({ codexDir, claudeDir, now })); samples.push(result.ms); reference = result.value; }
  report.baseline = { root, limitsStatusMs: range(samples) };
  // Sin ventana, para comparar todos los avisos y no solo los de la semana.
  report.baseline.allHits = (await timed(async () => (reference.allHits = await oldSources.claudeLimitHits(claudeDir)).length)).value;
}

const cold = [], warm = [];
let current = null;
for (let run = 0; run < runs; run++) {
  const cache = limitsCache();
  const first = await timed(() => limitsStatus({ codexDir, claudeDir, now, cache })); cold.push(first.ms); current = first.value;
  const second = await timed(() => limitsStatus({ codexDir, claudeDir, now, cache })); warm.push(second.ms);
  if (!isDeepStrictEqual(second.value, first.value)) throw new Error('La lectura con caché difiere de la lectura en frío');
  report.cachedFiles = { claude: cache.claude.size, codex: cache.codex.size };
}
report.current = { coldMs: range(cold), warmMs: range(warm) };
report.notices = current.providers.find(provider => provider.id === 'claude')?.notices?.map(({ kind, count }) => ({ kind, count })) ?? null;
if (reference) {
  const { allHits, ...status } = reference;
  report.equalToBaseline = { limitsStatus: isDeepStrictEqual(current, status), allHits: isDeepStrictEqual(await claudeLimitHits(claudeDir), allHits) };
}
console.log(JSON.stringify(report, null, 2));
if (reference && !(report.equalToBaseline.limitsStatus && report.equalToBaseline.allHits)) process.exitCode = 1;
