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
    // PAGE builds one page by itself, so that nothing is split into a file the two would share.
    rolldownOptions: { input: process.env['PAGE'] ? { page: at(process.env['PAGE']) } : { index: at('index.html'), trade: at('proofs/trade.html'), chart: at('proofs/chart.html'), desk: at('proofs/desk.html'), scene: at('proofs/scene.html'), unmarked: at('proofs/unmarked.html'), graph: at('proofs/graph.html') } },
  },
});
