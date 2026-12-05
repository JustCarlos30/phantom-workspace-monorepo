import { useSyncExternalStore } from 'react';
import { themeStore, type ThemeSettings, type ThemeState } from './store.ts';

/**
 * Tema actual y cómo cambiarlo. Solo se vuelve a renderizar quien lo llama: el resto de la app
 * cambia por CSS.
 *
 * ```tsx
 * const { scheme, theme, setTheme } = useTheme();
 * setTheme({ theme: 'system', ambient: 'purple', density: 'compact' });
 * ```
 */
export function useTheme(): ThemeState & { setTheme: (patch: Partial<ThemeSettings>) => void } {
  const state = useSyncExternalStore(themeStore.subscribe, themeStore.get, themeStore.get);
  return { ...state, setTheme: themeStore.set };
}
