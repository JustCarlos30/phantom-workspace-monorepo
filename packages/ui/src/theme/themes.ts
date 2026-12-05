/**
 * Temas. `light` y `dark` son los dos esquemas base; un tema personalizado parte de uno y
 * sobrescribe valores de sus tokens, nunca nombres (STANDARDS §2).
 *
 * Se aplican en un elemento con `data-theme="<base>"` y, si es personalizado,
 * `data-theme-variant="<id>"`. Los de `customThemes` se compilan con el resto del CSS; los que
 * llegan en runtime (ajustes del usuario) se inyectan con `registerTheme()` desde `store.ts`.
 */
// Desde `define` y `axes`, no desde el índice: el registro completo no debe llegar al bundle de runtime.
import type { Overrides } from '../tokens/axes.ts';
import { cssVar, type Status } from '../tokens/define.ts';
import type { colorByTheme } from '../tokens/color.ts';
import type { materialByTheme } from '../tokens/material.ts';

export type ColorScheme = 'light' | 'dark';

/** Tokens que un tema puede cambiar: los que ya varían entre claro y oscuro. */
export type ThemeableToken = keyof (typeof colorByTheme)['tokens'] | keyof (typeof materialByTheme)['tokens'];

export interface ThemeDefinition {
  /** Minúsculas y guiones: va en un atributo. */
  id: string;
  label: string;
  base: ColorScheme;
  overrides: Partial<Record<ThemeableToken, string>> & Overrides;
  status?: Status;
}

export function defineTheme<const T extends ThemeDefinition>(theme: T): T {
  if (!/^[a-z][a-z0-9-]*$/.test(theme.id)) throw new Error(`Id de tema no válido: ${theme.id}`);
  return theme;
}

export const baseThemes = [
  { id: 'dark', label: 'Oscuro', base: 'dark' },
  { id: 'light', label: 'Claro', base: 'light' },
] as const satisfies readonly Pick<ThemeDefinition, 'id' | 'label' | 'base'>[];

/** Más separación entre planos y texto secundario más claro, sobre el oscuro. */
export const contrast = defineTheme({
  id: 'contrast',
  label: 'Oscuro de alto contraste',
  base: 'dark',
  status: 'alpha',
  overrides: {
    canvas: 'oklch(0.08 0.004 265)',
    border: 'oklch(1 0 0 / 0.22)',
    'border-strong': 'oklch(1 0 0 / 0.36)',
    'ink-2': 'oklch(0.84 0.006 265)',
    'ink-3': 'oklch(0.74 0.008 265)',
    'ink-disabled': 'oklch(0.56 0.008 265)',
  },
});

/** Temas personalizados que vienen con la librería. */
export const customThemes: readonly ThemeDefinition[] = [contrast];

export const themeSelector = (id: string) => `[data-theme-variant="${id}"]`;

/** CSS de un tema como texto, para inyectarlo en runtime. */
export function themeCss(theme: ThemeDefinition): string {
  const body = Object.entries(theme.overrides)
    .map(([name, value]) => `${cssVar(name)}: ${value};`)
    .join(' ');
  return `${themeSelector(theme.id)} { ${body} }`;
}
