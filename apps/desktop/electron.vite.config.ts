import { resolve } from 'node:path';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// El sistema de diseño (packages/ui): componentes, patrones y tokens.
const repo = resolve(__dirname, '../..');
const ui = resolve(repo, 'packages/ui');

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), vanillaExtractPlugin()],
    resolve: { alias: { '@ds': resolve(ui, 'src') } },
    // El renderer importa packages/ui y las fuentes de node_modules de la raíz: el dev server debe servirlos.
    server: { fs: { allow: [repo] } },
  },
});
