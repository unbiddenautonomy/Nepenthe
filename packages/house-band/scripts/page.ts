/**
 * Builds the room and the band's sound thread into dist/, and stops when a part is over its size.
 *   node scripts/page.ts [--serve]
 * esbuild comes with the site's own tools.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = join(HERE, 'dist');
const PARTS = { page: 'room/main.ts', 'band-thread': 'engine/thread.ts', 'band-kit': 'engine/kit-maker.ts' };
/** Compressed sizes in thousands of bytes, from the plan. */
const BUDGETS: [what: string, code: string, most: number][] = [
  ['The composer, the links and house', "export * from './core/composer.ts'; export * from './core/link.ts'; export * from './styles/house.ts';", 12],
  ['The page', "import './room/main.ts';", 40],
  ['The instruments and the sound thread', "import './engine/thread.ts';", 25],
];

export async function buildPage(entries: Record<string, string> = PARTS): Promise<void> {
  mkdirSync(DIST, { recursive: true });
  await build({ absWorkingDir: HERE, entryPoints: entries, outdir: DIST, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning' });
  for (const file of ['index.html', 'look.css', 'room.css']) copyFileSync(join(HERE, 'room', file), join(DIST, file));
  // As text, because some hosts will not serve a file of bare numbers.
  writeFileSync(join(DIST, 'band-model.json'), JSON.stringify(readFileSync(join(HERE, 'ask/model/band.bin')).toString('base64')));
}
async function sizes(): Promise<boolean> {
  let fits = true;
  for (const [what, code, most] of BUDGETS) {
    const { outputFiles } = await build({ absWorkingDir: HERE, stdin: { contents: code, resolveDir: HERE, loader: 'ts' }, bundle: true, minify: true, format: 'esm', target: 'es2022', write: false }), size = gzipSync(outputFiles[0]!.contents).length / 1000;
    console.log(`${what}: ${size.toFixed(1)} KB of ${most} KB${size > most ? ', which is too big' : ''}`);
    fits &&= size <= most;
  }
  return fits;
}
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
/** Serves dist/ to this machine only, on any free port. */
export const serve = (port = 0): Promise<{ url: string; close: () => void }> => new Promise((done) => {
  const server = createServer((ask, answer) => {
    const path = join(DIST, new URL(ask.url ?? '/', 'http://x').pathname.replace(/\/$/, '/index.html'));
    try { const body = readFileSync(path); answer.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body); } catch { answer.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => { const at = server.address(); done({ url: `http://127.0.0.1:${typeof at === 'object' && at ? at.port : port}/`, close: () => server.close() }); });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildPage();
  if (!(await sizes())) process.exit(1);
  if (process.argv.includes('--serve')) console.log(`Open ${(await serve(4310)).url}`);
}
