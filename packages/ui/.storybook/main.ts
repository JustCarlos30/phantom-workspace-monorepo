import type { StorybookConfig } from '@storybook/react-vite';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.mdx', '../src/**/*.stories.tsx'],
  core: { disableWhatsNewNotifications: true, disableTelemetry: true },
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-themes'],
  // `vista` publica el 6006 del contenedor en un puerto libre del host. Storybook fija `hmr.port`
  // en 6006 y el cliente de Vite abría el websocket contra el 6006 del host (otro Storybook o
  // nada): sin recarga en caliente. Sin `port`, el cliente usa el puerto de la página.
  viteFinal: (vite) => {
    const hmr = vite.server?.hmr;
    if (hmr && typeof hmr === 'object') delete hmr.port;
    // Tokens, temas y estilos en TypeScript (ADR 0011): se compilan a CSS en build.
    vite.plugins = [...(vite.plugins ?? []), vanillaExtractPlugin()];
    return vite;
  },
};

export default config;
