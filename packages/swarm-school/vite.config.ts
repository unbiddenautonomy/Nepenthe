import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The zoo's files, the Board and the drawing sheet are fetched when somebody opens them, so each gets a folder and a budget of its own. */
const folderOf = (files: readonly string[]) => (files.some((f) => /\/zoo\/(lessons\/\w+|champions)\.json$/.test(f)) ? 'zoo' : files.some((f) => /\/board\/results\.json$/.test(f)) ? 'board' : files.some((f) => /\/(room\/editor|core\/wobble)\.ts$/.test(f)) ? 'drawing' : 'assets');

export default defineConfig({
  base: '/play/swarm-school/',
  build: { outDir: process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../public/play/swarm-school', import.meta.url)), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { output: { chunkFileNames: ({ moduleIds }) => `${folderOf(moduleIds)}/[name]-[hash].js` } } },
  worker: { format: 'es' },
});
