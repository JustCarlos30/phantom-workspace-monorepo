/**
 * Chequeo de tokens (ADR 0011). Falla si algo usa un `--ph-*` que no existe y avisa de lo que
 * conviene limpiar. Se ejecuta con node, sin compilar: `npm run tokens:check`.
 *
 * - Error: referencia a un token sin definir (en tokens, ejes, temas, CSS o TS de componentes).
 * - Error: un eje o un tema sobrescribe un token que no existe (crearía un nombre nuevo).
 * - Aviso: token `deprecated` todavía en uso.
 * - Informe: tokens sin uso y variables `--ph-*` definidas fuera del registro.
 */
import fs from 'node:fs';
import path from 'node:path';
import { compositionAxes, reducedMotion, registry, userAxes } from '../src/tokens/index.ts';
import { customThemes } from '../src/theme/themes.ts';

const root = path.resolve(import.meta.dirname, '../src');
const defined = new Set(registry.map((t) => t.name));
const errors: string[] = [];
const warnings: string[] = [];

const files: string[] = [];
(function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(css|tsx?|mdx)$/.test(entry.name)) files.push(full);
  }
})(root);

// Variables --ph-* que se definen en CSS fuera del registro (p. ej. canvas.tokens.css).
const local = new Map<string, string>();
for (const file of files.filter((f) => f.endsWith('.css'))) {
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/(?:^|[;{\s])--ph-([a-z0-9-]+)\s*:/g)) {
    const name = m[1]!;
    if (!defined.has(name as never) && !local.has(name)) local.set(name, path.relative(root, file));
  }
}

const used = new Map<string, Set<string>>();
for (const file of files) {
  if (file.includes(`${path.sep}tokens${path.sep}`)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/var\(--ph-([a-z0-9-]+)(?![a-z0-9-]*\$\{)/g)) {
    const name = m[1]!;
    if (name.endsWith('-')) continue; // Plantilla: `var(--ph-space-${n})`.
    (used.get(name) ?? used.set(name, new Set()).get(name)!).add(path.relative(root, file));
  }
}

// Uso tipado desde .css.ts: `vars.radiusControl` → radius-control.
const byCamel = new Map(registry.map((t) => [t.name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase()), t.name as string]));
for (const file of files.filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))) {
  if (file.includes(`${path.sep}tokens${path.sep}`)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\bvars\.([a-zA-Z0-9]+)/g)) {
    const name = byCamel.get(m[1]!);
    if (name) (used.get(name) ?? used.set(name, new Set()).get(name)!).add(path.relative(root, file));
  }
  // Literales en estilos tipados: lo mismo que stylelint prohíbe en los CSS Modules (STANDARDS §3).
  if (file.endsWith('.css.ts')) {
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const m of code.matchAll(/#[0-9a-fA-F]{3,8}\b|\b\d*\.?\d+px\b|\b(?:rgb|hsl|oklch)a?\(/g)) {
      errors.push(`${path.relative(root, file)}: valor literal «${m[0]}»; usa un token (vars.*)`);
    }
  }
}

const refsIn = (value: string) => [...value.matchAll(/var\(--ph-([a-z0-9-]+)/g)].map((m) => m[1]!);
for (const t of registry) {
  for (const value of [t.value, t.light, t.dark]) {
    for (const ref of refsIn(value ?? '')) {
      if (!defined.has(ref as never)) errors.push(`${t.name} usa --ph-${ref}, que no existe`);
      (used.get(ref) ?? used.set(ref, new Set()).get(ref)!).add('tokens');
    }
  }
}

const overrideSets: [string, Record<string, string>][] = [
  ...Object.values({ ...userAxes, ...compositionAxes }).flatMap((a) =>
    Object.entries(a.options as Record<string, Record<string, string>>).map(([o, v]) => [`data-${a.attribute}="${o}"`, v] as [string, Record<string, string>]),
  ),
  ['prefers-reduced-motion', reducedMotion],
  ...customThemes.map((t) => [`tema ${t.id}`, t.overrides] as [string, Record<string, string>]),
];
for (const [where, overrides] of overrideSets) {
  for (const [name, value] of Object.entries(overrides)) {
    if (!defined.has(name as never)) errors.push(`${where} sobrescribe --ph-${name}, que no existe`);
    for (const ref of refsIn(value)) {
      if (!defined.has(ref as never)) errors.push(`${where} usa --ph-${ref}, que no existe`);
      (used.get(ref) ?? used.set(ref, new Set()).get(ref)!).add('tokens');
    }
  }
}

for (const [name, where] of used) {
  if (defined.has(name as never) || local.has(name)) continue;
  errors.push(`--ph-${name} no existe (en ${[...where].slice(0, 3).join(', ')})`);
}
for (const t of registry) {
  if (t.status === 'deprecated' && used.has(t.name)) warnings.push(`--ph-${t.name} está deprecated y se usa en ${[...used.get(t.name)!].join(', ')}`);
}

const unused = registry.filter((t) => !used.has(t.name)).map((t) => t.name);
const counts = new Map<string, number>();
for (const t of registry) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
const byCategory = [...counts].map(([c, n]) => `${c} ${n}`);

console.log(`tokens: ${registry.length} (${byCategory.join(' · ')})`);
console.log(`fuera del registro: ${local.size} (${[...new Set(local.values())].join(', ')})`);
if (unused.length) console.log(`sin uso directo (${unused.length}): ${unused.join(', ')}`);
for (const w of warnings) console.warn(`aviso: ${w}`);
for (const e of errors) console.error(`error: ${e}`);
if (errors.length) process.exit(1);
