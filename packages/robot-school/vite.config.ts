import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/play/robot-school/',
  build: { outDir: process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../public/play/robot-school', import.meta.url)), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'es' },
});
