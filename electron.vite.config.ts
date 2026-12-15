import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const sharedAlias = { '@shared': resolve(import.meta.dirname, 'src/shared') };

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { ...sharedAlias, '@main': resolve(import.meta.dirname, 'src/main') } },
    build: {
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, 'src/main/app.ts') },
      },
    },
  },
  preload: {
    // Preload berjalan di sandbox: hanya modul 'electron' yang tersedia,
    // jadi zod harus dibundel, bukan di-require dari node_modules.
    plugins: [externalizeDepsPlugin({ exclude: ['zod'] })],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, 'src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { ...sharedAlias, '@renderer': resolve(import.meta.dirname, 'src/renderer') },
    },
    build: {
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, 'src/renderer/index.html') },
      },
    },
  },
});
