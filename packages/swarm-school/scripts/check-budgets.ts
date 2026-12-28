/** The room's weight, compressed, as a visitor downloads it. It runs after the build and stops it when a budget is broken. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Kilobytes for the page: its HTML, its style and all of its code. Then for the fast engine, which holds the exam and is fetched after Play, for the zoo's champions and lessons, for the Board, for the drawing sheet, and for the wall of evolved bodies, which are fetched when they are opened. */
const PAGE = 88, ENGINE = 15, ZOO = 1000, BOARD = 300, DRAWING = 10, EVOLVE = 10;
const folder = process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../../public/play/swarm-school', import.meta.url));
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(html|js|css|wasm)$/.test(f)).map((f) => ({ f, size: gzipSync(readFileSync(join(folder, f)), { level: 9 }).length / 1000 }));
const weigh = (some: typeof files) => some.reduce((sum, { size }) => sum + size, 0), of = (folder: string) => weigh(files.filter(({ f }) => f.startsWith(folder))), engine = weigh(files.filter(({ f }) => f.endsWith('.wasm'))), zoo = of('zoo'), board = of('board'), drawing = of('drawing'), evolve = of('evolve'), page = weigh(files) - engine - zoo - board - drawing - evolve;
console.log(`The page is ${page.toFixed(1)} KB compressed, of ${PAGE} KB allowed. The fast engine is ${engine.toFixed(1)} KB, of ${ENGINE}, the zoo ${zoo.toFixed(0)} KB, of ${ZOO}, the Board ${board.toFixed(0)} KB, of ${BOARD}, the drawing sheet ${drawing.toFixed(1)} KB, of ${DRAWING}, and the wall of evolved bodies ${evolve.toFixed(1)} KB, of ${EVOLVE}.`);
if (page > PAGE || engine > ENGINE || zoo > ZOO || board > BOARD || drawing > DRAWING || evolve > EVOLVE) { console.error(files.map(({ f, size }) => `${f} ${size.toFixed(1)} KB`).join('\n')); process.exit(1); }
