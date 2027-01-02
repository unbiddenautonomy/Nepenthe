/**
 * Records Rangrez's loop and poster from a real game: two bots next door, and a hand that picks patches and stitches them.
 * Start the copy first (node scripts/deploy-demos.ts --prepare, then
 * npx wrangler dev --config .scratch/rangrez/wrangler.jsonc --port 4311), then: node tools/rangrez/record-loop.ts [address]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const address = process.argv[2] ?? 'http://localhost:4311/', kept = mkdtempSync(join(tmpdir(), 'rangrez-'));
/** The screen, the day the film starts on, and how long it is. */
const VIEW = { width: 1600, height: 1000 }, FROM = 7, SECONDS = 9, RATE = 30;
/** Nothing moves while somebody thinks. That long at most, in seconds, is kept of it. */
const REST = 0.3;
type Patch = { id: number; color: string; value: number };
type Game = { phase: string; round: number; you: number; current: number; pool: Patch[]; players: { window: (Patch | null)[]; placed: boolean; pattern: { rows: string[] } }[] };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' });
const page = await (await browser.newContext({ viewport: VIEW, colorScheme: 'light' })).newPage();
await page.addInitScript(() => { localStorage.setItem('rz-toured', '1'); localStorage.setItem('rz-numbers', 'off'); });
await page.goto(address);
await page.fill('#uname', 'Asha'); await page.click('[data-do="auth guest"]'); await page.click('[data-do="create"]'); await page.waitForSelector('.bigcode');
for (const n of [0, 1]) { await page.locator('[data-do^="addbot"]').nth(n).click(); await page.waitForFunction((n) => document.querySelectorAll('.players li').length === n + 2, n); }
await page.click('[data-do="start"]'); await page.locator('.pick').first().click(); await page.click('[data-do="usecloth"]'); await page.waitForSelector('.basket');

const game = () => page.evaluate('S') as Promise<Game>;
const sides = (i: number) => [i % 5 ? i - 1 : -1, i % 5 < 4 ? i + 1 : -1, i - 5, i + 5].filter((k) => k >= 0 && k < 20);
const around = (i: number) => Array.from({ length: 20 }, (_, k) => k).filter((k) => k !== i && Math.abs((k % 5) - (i % 5)) < 2 && Math.abs(Math.floor(k / 5) - Math.floor(i / 5)) < 2);
/** The game's own rules: the mark, no neighbour alike, and touching what is already stitched. */
const fits = (rows: string[], cloth: (Patch | null)[], d: Omit<Patch, 'id'>, i: number) => {
  const mark = rows[Math.floor(i / 5)]![i % 5]!;
  return !cloth[i] && (mark === '.' || mark === d.color || mark === String(d.value)) && sides(i).every((k) => cloth[k]?.color !== d.color && cloth[k]?.value !== d.value) && (!cloth.some(Boolean) || around(i).some((k) => cloth[k]));
};
/** How many kinds of patch still fit each empty square: a move that closes a square is a bad one. */
const open = (rows: string[], cloth: (Patch | null)[]) => cloth.reduce((sum, d, i) => { if (d) return sum; let n = 0; for (const color of 'RYGBP') for (let value = 1; value < 7; value++) n += Number(fits(rows, cloth, { color, value }, i)); return sum + Math.sqrt(n) - (n ? 0 : 6); }, 0);
const best = (g: Game) => {
  const { window: cloth, pattern: { rows } } = g.players[g.you]!; let top: { die: number; cell: number; worth: number } | null = null;
  for (const d of g.pool) for (let i = 0; i < 20; i++) if (fits(rows, cloth, d, i)) {
    const next = cloth.slice(); next[i] = d; const worth = open(rows, next) + (rows[Math.floor(i / 5)]![i % 5] === '.' ? 0 : 2.5) + 4 - sides(i).length;
    if (!top || worth > top.worth) top = { die: d.id, cell: i, worth };
  }
  return top;
};

const frames: { at: number; file: string }[] = [], cdp = await page.context().newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const file = join(kept, `${String(frames.length).padStart(5, '0')}.jpg`); writeFileSync(file, data, 'base64'); frames.push({ at: metadata.timestamp!, file });
  void cdp.send('Page.screencastFrameAck', { sessionId });
});
const long = () => frames.reduce((a, f, i) => a + (i ? Math.min(REST, f.at - frames[i - 1]!.at) : 0), 0);
let filming = false;
for (let g = await game(); g.phase === 'playing' && !(filming && long() > SECONDS + 1); g = await game()) {
  if (!filming && g.round >= FROM && g.current === g.you) { filming = true; await page.waitForTimeout(2500); await page.screenshot({ path: join(kept, 'poster.png') }); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 96 }); }
  if (g.current !== g.you) { await page.waitForTimeout(60); continue; }
  const move = g.players[g.you]!.placed ? null : best(g);
  if (filming) await page.waitForTimeout(250);
  if (!move) { await page.locator('.go [data-do="pass"]').click({ timeout: 800 }).catch(() => {}); await page.waitForTimeout(120); continue; }   // the turn may have ended by itself
  await page.locator(`.basket [data-die="${move.die}"]`).click(); await page.waitForTimeout(filming ? 420 : 20);
  await page.locator(`.cell.can[data-idx="${move.cell}"]`).click(); await page.waitForTimeout(filming ? 450 : 40);
}
if (filming) await cdp.send('Page.stopScreencast');
const end = await game(); console.log(`day ${end.round}, ${end.players[end.you]!.window.filter(Boolean).length} patches stitched`);
await browser.close();

const root = fileURLToPath(new URL('../../', import.meta.url)); mkdirSync(join(root, 'loops'), { recursive: true });
const list = join(kept, 'list.txt'); writeFileSync(list, frames.map((f, i) => `file '${f.file}'\nduration ${Math.min(REST, (frames[i + 1]?.at ?? f.at + 0.1) - f.at).toFixed(4)}`).join('\n'));
const loop = join(root, 'loops/rangrez.mp4'), poster = join(root, 'posters/rangrez.webp'), quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
// The last half second melts into the first, so that the loop has no jump.
const melt = 0.5, cut = `[0:v]fps=${RATE},scale=1200:750:flags=lanczos,trim=0:${SECONDS},setpts=PTS-STARTPTS,split[a][b];[a]trim=${melt}:${SECONDS},setpts=PTS-STARTPTS[x];[b]trim=0:${melt},setpts=PTS-STARTPTS[y];[x][y]xfade=transition=fade:duration=${melt}:offset=${SECONDS - 2 * melt}[v]`;
execFileSync('ffmpeg', [...quiet, '-f', 'concat', '-safe', '0', '-i', list, '-filter_complex', cut, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', loop]);
execFileSync('ffmpeg', [...quiet, '-i', join(kept, 'poster.png'), '-vf', 'scale=1200:750:flags=lanczos', '-c:v', 'libwebp', '-quality', '74', poster]);
console.log(`${frames.length} pictures, ${SECONDS - melt} seconds, ${Math.round(statSync(loop).size / 1000)} KB, and a poster of ${Math.round(statSync(poster).size / 1000)} KB. The pictures are in ${kept}.`);
