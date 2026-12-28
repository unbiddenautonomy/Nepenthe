import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/play/graded-forecast/',
  build: { outDir: process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../public/play/graded-forecast', import.meta.url)), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
});
