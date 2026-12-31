/**
 * The built room as one HTML file that opens from a disk or a private page, for trying it away from the site. `--mode`
 * is `room`, `bench` or `record`. All three carry the type, the first two the networks, and the room the Board as well.
 *
 *   npm run build -w @nepenthe/robot-school && node tools/robot/one-file.ts --mode record --title "Robot school: teach by hand" --about "…" --out /tmp/record.html
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { textFrom } from '../../packages/robot-school/core/bytes.ts';
import { BUILT, PLACE } from './browser.ts';
import { flag } from './pool.ts';

const out = flag('out'), mode = flag('mode') ?? 'record', plain = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
if (!out) throw new Error('Say where the file goes: --out file.');
const file = (path: string) => join(BUILT, path.slice(PLACE.length)), read = (path: string) => readFileSync(file(path), 'utf8');
/** The style sheet with its two typefaces inside. */
const styled = (path: string) => read(path).replace(/url\((\/play\/[^)]+\.woff2)\)/g, (_, font: string) => `url(data:font/woff2;base64,${readFileSync(file(font)).toString('base64')})`);
const board = join(BUILT, 'board.json'), json = mode === 'room' && existsSync(board) ? `<script type="application/json" id="board-file">${readFileSync(board, 'utf8').replaceAll('<', '\\u003c')}</script>` : '';
let page = readFileSync(join(BUILT, 'index.html'), 'utf8'), script = '';
page = page.replace(/\s*<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src: string) => { script += read(src); return ''; })
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href: string) => `<style>${styled(href)}</style>`)
  .replace(/<title>[^<]*<\/title>/, () => `<title>${plain(flag('title') ?? 'Robot school')}</title>${flag('about') ? `\n    <meta name="claude:search" content="${plain(flag('about')!)}" />` : ''}`)
  .replace('<html ', () => `<html data-mode="${plain(mode)}" `)
  .replace('</body>', () => `${mode === 'record' ? '' : ['', 'feast-'].flatMap((big) => ['flow', 'diffusion', 'regression'].map((m) => big + m)).map((m) => `<script type="application/octet-stream" id="weights-${m}">${textFrom(readFileSync(join(BUILT, `weights/${m}.rsw`)))}</script>`).join('')}${json}<script type="module">${script.replaceAll('</script', '<\\/script')}</script></body>`);
if (/(?:src|href)="\/play|url\(\/play/.test(page)) throw new Error('The page still asks for another file.');
writeFileSync(out, page);
console.log(`${out}: ${(page.length / 1024).toFixed(0)} KB`);
