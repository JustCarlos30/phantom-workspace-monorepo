/**
 * Sistema de temas (ADR 0011). Runtime ligero: no importa el registro de tokens.
 *
 * - Antes de montar React: `applyStoredTheme()`.
 * - En componentes: `useTheme()`.
 * - Temas propios: `defineTheme()` + `registerTheme()`.
 * - CSS de tokens: `import 'phantom-ui/theme/tokens.css'` (lo emite `tokens.css.ts`).
 */
export { applyStoredTheme, applyTheme, DEFAULT_SETTINGS, listThemes, registerTheme, themeStore } from './store.ts';
export type { ThemePreference, ThemeSettings, ThemeState } from './store.ts';
export { baseThemes, contrast, customThemes, defineTheme, themeCss } from './themes.ts';
export type { ColorScheme, ThemeableToken, ThemeDefinition } from './themes.ts';
export { useTheme } from './useTheme.ts';
export type { Ambient, Density, Mono, Sans } from '../tokens/axes.ts';
