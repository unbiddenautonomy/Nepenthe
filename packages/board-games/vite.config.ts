import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  base: '/play/board-games/',
  plugins: [solid()],
  // A test can point this at another set of theme folders. Nothing else in the page knows where they are.
  resolve: { alias: process.env.THEMES_DIR ? [{ find: /^(\.\.\/)+themes\/index\.ts$/, replacement: `${process.env.THEMES_DIR}/index.ts` }] : [] },
  build: { outDir: process.env.OUT_DIR ?? at('../../public/play/board-games'), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  server: { fs: { allow: [at('../..'), ...(process.env.THEMES_DIR ? [process.env.THEMES_DIR] : [])] } },
});
