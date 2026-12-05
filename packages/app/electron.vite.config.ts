import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Raíz del monorepo: el sistema de diseño (src/components, src/patterns, tokens) vive allí.
const root = resolve(__dirname, '../..');

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
    resolve: { alias: { '@ds': resolve(root, 'src') } },
    // El renderer importa archivos fuera de packages/app: hay que dejar que el dev server los sirva.
    server: { fs: { allow: [root] } },
  },
});
