/**
 * Registro de tokens: la única fuente (ADR 0011).
 *
 * - `groups`: todos los grupos, para emitir CSS y pintar las tablas de Foundations.
 * - `registry`: lista plana con nombre, categoría, ámbito, valores y estado de cada token.
 * - `vars`: referencias tipadas para `.css.ts` (`vars.ink2` → `'var(--ph-ink-2)'`).
 */
import { mono, sans, userAxes } from './axes.ts';
import { canvas, canvasAmbient, canvasByTheme } from './canvas.ts';
import { color, colorAmbient, colorByTheme, colorRoles } from './color.ts';
import { cssVar, type Category, type Group, type Scope, type Status, type ThemedGroup } from './define.ts';
import { layer } from './layer.ts';
import { material, materialAmbient, materialByTheme, materialRoles } from './material.ts';
import { motion } from './motion.ts';
import { shape } from './shape.ts';
import { space } from './space.ts';
import { typographyRoles } from './typography.ts';

export * from './axes.ts';
export * from './define.ts';

export const themedGroups = [colorByTheme, materialByTheme, canvasByTheme] as const;

export const groups = [
  colorRoles,
  materialRoles,
  colorAmbient,
  materialAmbient,
  canvasAmbient,
  typographyRoles,
  color,
  material,
  space,
  shape,
  motion,
  layer,
  canvas,
] as const;

type TokensOf<G> = G extends { tokens: infer T } ? keyof T & string : never;

/** Nombre de cualquier token, sin prefijo: `'ink-2'`, `'radius-control'`… */
export type TokenName =
  | TokensOf<(typeof themedGroups)[number]>
  | TokensOf<(typeof groups)[number]>
  /** Familias: las definen los ejes `sans` y `mono`. */
  | 'font-sans'
  | 'font-display'
  | 'font-mono';

type Camel<S extends string> = S extends `${infer H}-${infer T}` ? `${H}${Capitalize<Camel<T>>}` : S;

export type Vars = { readonly [N in TokenName as Camel<N>]: `var(--ph-${N})` };

export interface RegistryEntry {
  name: TokenName;
  cssVar: string;
  category: Category;
  /** `theme` para los que cambian con claro/oscuro. */
  scope: Scope;
  value?: string;
  light?: string;
  dark?: string;
  description?: string;
  status: Status;
}

const camel = (name: string) => name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

function entries(): RegistryEntry[] {
  const list: RegistryEntry[] = [];
  for (const g of themedGroups as readonly ThemedGroup[]) {
    for (const [name, t] of Object.entries(g.tokens)) {
      list.push({ name: name as TokenName, cssVar: cssVar(name), category: g.category, scope: 'theme', light: t.light, dark: t.dark, description: t.description, status: t.status ?? 'stable' });
    }
  }
  for (const g of groups as readonly Group[]) {
    for (const [name, t] of Object.entries(g.tokens)) {
      list.push({ name: name as TokenName, cssVar: cssVar(name), category: g.category, scope: g.scope, value: t.value, description: t.description, status: t.status ?? 'stable' });
    }
  }
  for (const a of [sans, mono]) {
    for (const [name, value] of Object.entries(a.options[a.default as keyof typeof a.options] as Record<string, string>)) {
      list.push({ name: name as TokenName, cssVar: cssVar(name), category: 'typography', scope: 'font', value, description: `Eje \`data-${a.attribute}\`.`, status: 'stable' });
    }
  }
  return list;
}

export const registry: readonly RegistryEntry[] = entries();

export const vars = Object.fromEntries(registry.map((t) => [camel(t.name), `var(${t.cssVar})`])) as Vars;

export { userAxes };
