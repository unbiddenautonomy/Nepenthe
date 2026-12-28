/** The room's weight, compressed, as a visitor downloads it. It runs after the build and stops it when a budget is broken. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Kilobytes for the page: its HTML, its style and all of its code. Then for the fast engine, which holds the exam and is fetched after Play, for the zoo's champions and lessons, for the Board, and for the drawing sheet, which are fetched when they are opened. */
const PAGE = 75, ENGINE = 12, ZOO = 1000, BOARD = 300, DRAWING = 10;
const folder = process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../../public/play/swarm-school', import.meta.url));
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(html|js|css|wasm)$/.test(f)).map((f) => ({ f, size: gzipSync(readFileSync(join(folder, f)), { level: 9 }).length / 1000 }));
const weigh = (some: typeof files) => some.reduce((sum, { size }) => sum + size, 0), of = (folder: string) => weigh(files.filter(({ f }) => f.startsWith(folder))), engine = weigh(files.filter(({ f }) => f.endsWith('.wasm'))), zoo = of('zoo'), board = of('board'), drawing = of('drawing'), page = weigh(files) - engine - zoo - board - drawing;
console.log(`The page is ${page.toFixed(1)} KB compressed, of ${PAGE} KB allowed. The fast engine is ${engine.toFixed(1)} KB, of ${ENGINE}, the zoo ${zoo.toFixed(0)} KB, of ${ZOO}, the Board ${board.toFixed(0)} KB, of ${BOARD}, and the drawing sheet ${drawing.toFixed(1)} KB, of ${DRAWING}.`);
if (page > PAGE || engine > ENGINE || zoo > ZOO || board > BOARD || drawing > DRAWING) { console.error(files.map(({ f, size }) => `${f} ${size.toFixed(1)} KB`).join('\n')); process.exit(1); }
