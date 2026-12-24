import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  // Every address in the built page is relative, so it runs from any folder.
  base: './',
  plugins: [solid()],
  build: {
    outDir: process.env['OUT_DIR'] ?? at('dist'), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false },
    rolldownOptions: { input: { index: at('index.html'), chart: at('proofs/chart.html') } },
  },
});
