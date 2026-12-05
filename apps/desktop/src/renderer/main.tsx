import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyStoredTheme, themeStore } from '@ds/theme';
import '@ds/styles/global.css';
import '@ds/foundations/fonts.css';
import '@ds/theme/tokens.css';
import './app.css';
import { App } from './App';

// Antes del primer render: el tema guardado ya está en <html> cuando React pinta.
applyStoredTheme();

// Electron sigue al tema de la app (nativeTheme y fondo de la ventana).
function syncNative() {
  const { theme, scheme } = themeStore.get();
  // Un tema personalizado se pinta sobre su esquema base; para Electron cuenta ese esquema.
  const preference = theme === 'system' ? 'system' : scheme;
  window.phantom.theme.changed(preference, scheme);
}
syncNative();
themeStore.subscribe(syncNative);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
