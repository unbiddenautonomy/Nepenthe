import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The zoo's files, the Board, the drawing sheet and the wall of evolved bodies are fetched when somebody opens them, so each gets a folder and a budget of its own. */
const folderOf = (files: readonly string[]) => (files.some((f) => /\/zoo\/(lessons\/\w+|champions|wall)\.json$/.test(f)) ? 'zoo' : files.some((f) => /\/(board\/(results|effects)\.json|room\/board-charts\.ts)$/.test(f)) ? 'board' : files.some((f) => /\/(room\/editor|core\/wobble)\.ts$/.test(f)) ? 'drawing' : files.some((f) => /\/(room\/evolve|zoo\/breed)\.ts$/.test(f)) ? 'evolve' : 'assets');

/** The shaders without their comments and indents, which a visitor would only download. A message about a fault still names the right line, because every line stays. */
const shaders = { name: 'shaders', enforce: 'pre' as const, load: (id: string) => (id.endsWith('.wgsl?raw') ? `export default ${JSON.stringify(readFileSync(id.slice(0, -'?raw'.length), 'utf8').replace(/ *\/\/.*$/gm, '').replace(/^ +/gm, ''))}` : null) };

export default defineConfig({
  plugins: [shaders],
  base: '/play/swarm-school/',
  build: { outDir: process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../public/play/swarm-school', import.meta.url)), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { output: { chunkFileNames: ({ moduleIds }) => `${folderOf(moduleIds)}/[name]-[hash].js` } } },
  worker: { format: 'es' },
});
