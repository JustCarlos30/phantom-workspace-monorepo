/**
 * Forma de un token. Los tokens viven en TypeScript (ADR 0011): cada uno tiene nombre, valor,
 * descripción y estado, y de aquí salen el CSS (`theme/tokens.css.ts`), los tipos (`vars`) y las
 * tablas de Foundations.
 *
 * El nombre de la clave es el de la variable CSS sin el prefijo: `'ink-2'` → `--ph-ink-2`.
 * Así un token se encuentra igual con grep en TS y en CSS.
 */

/** Ciclo de vida de un token o componente. `deprecated` se mantiene hasta migrar todos sus usos. */
export type Status = 'stable' | 'beta' | 'alpha' | 'deprecated';

export type Category = 'color' | 'material' | 'typography' | 'space' | 'shape' | 'motion' | 'layer' | 'canvas';

/**
 * Dónde se declara un token. Cuanto más local, más ejes resuelve dentro de un subárbol:
 * - `root`: una vez en `:root`. Igual en todos los temas.
 * - `theme`: en `:root` y en cada `[data-theme]`, para resolver con el tema local.
 * - `ambient`: además en cada `[data-ambient]`, porque deriva del color del proyecto.
 * - `font`: en `:root` y donde cambia la familia (`[data-sans]`, `[data-mono]`).
 */
export type Scope = 'root' | 'theme' | 'ambient' | 'font';

export interface Meta {
  description?: string;
  /** Por defecto `stable`. */
  status?: Status;
}

export interface Token extends Meta {
  value: string;
}

/** Token cuyo valor cambia con el tema. */
export interface ThemedToken extends Meta {
  light: string;
  dark: string;
}

export interface Group<T extends Record<string, Token> = Record<string, Token>> {
  kind: 'group';
  category: Category;
  scope: Scope;
  tokens: T;
}

export interface ThemedGroup<T extends Record<string, ThemedToken> = Record<string, ThemedToken>> {
  kind: 'themed';
  category: Category;
  tokens: T;
}

export const PREFIX = 'ph';

/** `'ink-2'` → `'--ph-ink-2'`. */
export const cssVar = (name: string) => `--${PREFIX}-${name}` as const;

export function group<const T extends Record<string, Token>>(category: Category, scope: Scope, tokens: T): Group<T> {
  return { kind: 'group', category, scope, tokens };
}

export function themed<const T extends Record<string, ThemedToken>>(category: Category, tokens: T): ThemedGroup<T> {
  return { kind: 'themed', category, tokens };
}
