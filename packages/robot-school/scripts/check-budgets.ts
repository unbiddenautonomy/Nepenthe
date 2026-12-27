/** The room's weight, as a visitor downloads it. It runs after the build and stops it when a budget is broken. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

/** Kilobytes. The page is its HTML, its style and all of its code, and the core with the kernel is the part of it that plays an episode. The rest is fetched when it is needed. */
const PAGE = 70, CORE = 30, NETWORK = 700, BOARD = 300, RECORDED = 2000;
const home = fileURLToPath(new URL('..', import.meta.url)), folder = process.env['OUT_DIR'] ?? join(home, '../../public/play/robot-school');
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(folder, f)).isFile()), small = (bytes: Uint8Array | string) => gzipSync(bytes, { level: 9 }).length / 1000, weigh = (f: string) => small(readFileSync(join(folder, f)));

const all = 'all-of-the-core', made = await build({
  root: home, configFile: false, publicDir: false, logLevel: 'silent',
  build: { write: false, minify: true, target: 'es2022', lib: { entry: all, formats: ['es'], fileName: 'core' } },
  plugins: [{ name: all, enforce: 'pre', resolveId: (id) => (id.endsWith(all) ? `\0${all}` : null), load: (id) => (id === `\0${all}` ? readdirSync(join(home, 'core')).filter((f) => f.endsWith('.ts')).map((f) => `export * as ${f.replace(/\W/g, '_')} from ${JSON.stringify(join(home, 'core', f))};`).join('\n') : null) }],
});
const core = (Array.isArray(made) ? made : [made]).flatMap((one) => ('output' in one ? one.output : [])).reduce((sum, part) => sum + (part.type === 'chunk' ? small(part.code) : 0), 0);

const parts: [what: string, size: number, most: number][] = [
  ['The page', files.filter((f) => /\.(html|js|css)$/.test(f)).reduce((sum, f) => sum + weigh(f), 0), PAGE],
  ['its core and kernel', core, CORE],
  // The site sends a file of numbers as it is, so these two are weighed as they are.
  ['the largest network', Math.max(0, ...files.filter((f) => f.endsWith('.rsw')).map((f) => statSync(join(folder, f)).size / 1000)), NETWORK],
  ['the recorded episodes', files.filter((f) => f.startsWith('recorded')).reduce((sum, f) => sum + statSync(join(folder, f)).size / 1000, 0), RECORDED],
  ['the Board', existsSync(join(folder, 'board.json')) ? weigh('board.json') : 0, BOARD],
];
console.log(`${parts.map(([what, size, most]) => `${what} ${size.toFixed(1)} KB of ${most}`).join(', ')}.`);
const over = parts.filter(([, size, most]) => !(size > 0 && size <= most) && !(most === BOARD && size === 0));
if (over.length) { console.error(`Over its budget, or missing: ${over.map(([what]) => what).join(', ')}`); process.exit(1); }
