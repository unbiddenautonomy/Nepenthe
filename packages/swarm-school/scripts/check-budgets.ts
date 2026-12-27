/** The room's weight, compressed, as a visitor downloads it. It runs after the build and stops it when a budget is broken. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Kilobytes for the page: its HTML, its style and all of its code. Then for the zoo's champions and lessons, and for the Board, which are fetched when they are opened. */
const PAGE = 70, ZOO = 1000, BOARD = 300;
const folder = process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../../public/play/swarm-school', import.meta.url));
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(html|js|css)$/.test(f)).map((f) => ({ f, size: gzipSync(readFileSync(join(folder, f)), { level: 9 }).length / 1000 }));
const weigh = (some: typeof files) => some.reduce((sum, { size }) => sum + size, 0), of = (folder: string) => weigh(files.filter(({ f }) => f.startsWith(folder))), zoo = of('zoo'), board = of('board'), page = weigh(files) - zoo - board;
console.log(`The page is ${page.toFixed(1)} KB compressed, of ${PAGE} KB allowed. The zoo is ${zoo.toFixed(0)} KB, of ${ZOO}, and the Board ${board.toFixed(0)} KB, of ${BOARD}.`);
if (page > PAGE || zoo > ZOO || board > BOARD) { console.error(files.map(({ f, size }) => `${f} ${size.toFixed(1)} KB`).join('\n')); process.exit(1); }
