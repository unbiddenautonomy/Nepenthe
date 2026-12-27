import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The zoo's files are fetched when somebody opens them, so they get a folder and a budget of their own. */
const ofTheZoo = (files: readonly string[]) => files.some((f) => /\/zoo\/(lessons\/)?\w+\.json$/.test(f));

export default defineConfig({
  base: '/play/swarm-school/',
  build: { outDir: process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../public/play/swarm-school', import.meta.url)), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { output: { chunkFileNames: ({ moduleIds }) => `${ofTheZoo(moduleIds) ? 'zoo' : 'assets'}/[name]-[hash].js` } } },
  worker: { format: 'es' },
});
