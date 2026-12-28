/** The room's weight, compressed, as a visitor downloads it. It runs after the build and stops it when a budget is broken. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Kilobytes for the page: its HTML, its style and all of its code. It was 70 until the room became five pages, which load one at a time. */
const PAGE = 80;
const folder = process.env['OUT_DIR'] ?? fileURLToPath(new URL('../../../public/play/graded-forecast', import.meta.url));
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(html|js|css)$/.test(f)).map((f) => ({ f, size: gzipSync(readFileSync(join(folder, f)), { level: 9 }).length / 1000 }));
const page = files.reduce((sum, { size }) => sum + size, 0);
console.log(`The page is ${page.toFixed(1)} KB compressed, of ${PAGE} KB allowed.`);
if (page > PAGE) { console.error(files.map(({ f, size }) => `${f} ${size.toFixed(1)} KB`).join('\n')); process.exit(1); }
