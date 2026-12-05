/**
 * Estado del tema, fuera de React. Cambiar de tema escribe atributos `data-*` en un elemento y el
 * CSS hace el resto: ningún componente se vuelve a renderizar, solo quien lee `useTheme()`.
 *
 * - Preferencia: `system` sigue al sistema operativo (`prefers-color-scheme`).
 * - Se guarda en `localStorage` (si falla, sigue en memoria).
 * - `applyStoredTheme()` se llama antes de montar React: sin destello al abrir.
 */
import type { Ambient, Density, Mono, Sans } from '../tokens/axes.ts';
import { baseThemes, customThemes, themeCss, type ColorScheme, type ThemeDefinition } from './themes.ts';

export type ThemePreference = 'system' | string;

export interface ThemeSettings {
  /** `system`, `light`, `dark` o el id de un tema personalizado. */
  theme: ThemePreference;
  ambient: Ambient;
  density: Density;
  sans: Sans;
  mono: Mono;
}

export interface ThemeState extends ThemeSettings {
  /** Esquema que se pinta ahora, ya resuelto `system`. */
  scheme: ColorScheme;
  /** Tema que se pinta ahora: `light`, `dark` o un personalizado. */
  activeTheme: string;
}

export const DEFAULT_SETTINGS: ThemeSettings = {
  theme: 'system',
  ambient: 'blue',
  density: 'comfortable',
  sans: 'onest',
  mono: 'commit',
};

const STORAGE_KEY = 'phantom.theme';

const themes = new Map<string, ThemeDefinition>(customThemes.map((t) => [t.id, t]));
const injected = new Set<string>();

const media = () =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function load(): ThemeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ThemeSettings>) };
  } catch {
    // Almacenamiento no disponible o dañado: valores por defecto.
  }
  return { ...DEFAULT_SETTINGS };
}

function save(settings: ThemeSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sin almacenamiento: el tema vale para esta sesión.
  }
}

function resolve(settings: ThemeSettings): ThemeState {
  const systemScheme: ColorScheme = media()?.matches === false ? 'light' : 'dark';
  let activeTheme: string = settings.theme === 'system' ? systemScheme : settings.theme;
  const custom = themes.get(activeTheme);
  const isBase = baseThemes.some((t) => t.id === activeTheme);
  if (!custom && !isBase) activeTheme = systemScheme; // Tema desconocido (borrado o sin registrar).
  const scheme: ColorScheme = custom ? custom.base : (activeTheme as ColorScheme);
  return { ...settings, scheme, activeTheme };
}

/** Escribe el tema en un elemento (por defecto `<html>`). */
export function applyTheme(state: ThemeState, element: HTMLElement = document.documentElement) {
  const custom = themes.get(state.activeTheme);
  if (custom && !injected.has(custom.id) && !customThemes.includes(custom)) inject(custom);
  const set = (name: string, value: string | null) =>
    value === null ? element.removeAttribute(name) : element.setAttribute(name, value);
  set('data-theme', state.scheme);
  set('data-theme-variant', custom ? custom.id : null);
  set('data-ambient', state.ambient);
  set('data-density', state.density === 'comfortable' ? null : state.density);
  set('data-sans', state.sans);
  set('data-mono', state.mono);
}

function inject(theme: ThemeDefinition) {
  const style = document.createElement('style');
  style.dataset['phTheme'] = theme.id;
  style.textContent = themeCss(theme);
  document.head.append(style);
  injected.add(theme.id);
}

type Listener = () => void;
const listeners = new Set<Listener>();
let state: ThemeState | null = null;

function current(): ThemeState {
  return (state ??= resolve(load()));
}

function commit(next: ThemeState) {
  state = next;
  applyTheme(next);
  for (const listener of listeners) listener();
}

/** Con `system`, un cambio del sistema operativo se aplica al momento. */
const onSystemChange = () => commit(resolve(current()));

export const themeStore = {
  get: current,
  subscribe(listener: Listener) {
    listeners.add(listener);
    if (listeners.size === 1) media()?.addEventListener('change', onSystemChange);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) media()?.removeEventListener('change', onSystemChange);
    };
  },
  set(patch: Partial<ThemeSettings>) {
    const { scheme: _scheme, activeTheme: _active, ...settings } = current();
    const next = { ...settings, ...patch };
    save(next);
    commit(resolve(next));
  },
};

/** Registra un tema en runtime (p. ej. uno definido por el usuario). Cambia valores, nunca nombres. */
export function registerTheme(theme: ThemeDefinition) {
  themes.set(theme.id, theme);
  if (state?.activeTheme === theme.id || current().theme === theme.id) commit(resolve(current()));
}

export function listThemes(): readonly Pick<ThemeDefinition, 'id' | 'label' | 'base'>[] {
  return [...baseThemes, ...themes.values()];
}

/** Aplica lo guardado antes de montar React, para no pintar un fotograma con el tema equivocado. */
export function applyStoredTheme() {
  applyTheme(current());
}
