/**
 * Records the loop and the poster that the site shows before the room is opened. They come from the built room itself, with
 * one night's real files behind it: two days go by on the map beside the city's next five, then its rain, then which model wins
 * in each city, then the ranking changes its order when the judge changes, and a model is trained with and without its
 * engineered features. It is filmed a picture at a time, so it is smooth on a slow machine too. Needs ffmpeg.
 *   npm run page -w @nepenthe/graded-forecast && node tools/forecast/record-loop.ts FILES
 * FILES is a folder that the daily job packed, with every layer of the map in it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

declare const film: { held: boolean; step(ms: number): void };

const [files] = process.argv.slice(2), root = join(import.meta.dirname, '../..'), PATH = '/play/graded-forecast/', room = process.env['OUT_DIR'] ?? join(root, 'public', PATH);
if (!files || !existsSync(join(files, 'map/ai-east.bin'))) throw new Error('Say which folder the job packed its files into.');
const { run } = JSON.parse(readFileSync(join(files, 'today.json'), 'utf8')) as { run: string };
const RATE = 25, WIDE = 1040, HIGH = 780;
/** The room as it is, without its own title and its small print, because the site puts a window around it. The site folds the top right corner. */
const FRAMING = `html{scrollbar-gutter:auto}main{width:100%;height:100vh;margin:0;padding:0;gap:0;border-radius:0;box-shadow:none;overflow:hidden;align-content:start}
header{padding:8px 22px 0}header>div:first-child,footer,#notice,#where>.fields,#time>:is(input,button,#dates),.scale,.out,.lead,#days>.when,#said caption,#days>h3,#days>.soft,#other-judge,#more,#sure{display:none!important}
.plate{min-height:100vh;padding:18px 24px;border-radius:0;box-shadow:none}#forecast{grid-template-columns:580px minmax(0,1fr)}.pin{font-size:16px}#when{font-size:19px}
#ranks button:hover{border-color:transparent}*{caret-color:transparent}`;
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };
const kept = mkdtempSync(join(tmpdir(), 'forecast-loop-'));

const server = createServer((asked, answer) => {
  const path = new URL(asked.url ?? '/', 'http://localhost').pathname, name = path.slice(PATH.length) || 'index.html', file = name.startsWith('data/') ? join(files, name.slice(5)) : join(room, name), there = path.startsWith(PATH) && existsSync(file);
  answer.statusCode = there ? 200 : path === '/api/forecast/bet' ? 204 : 404;
  if (there) answer.setHeader('content-type', TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream');
  answer.end(there ? readFileSync(file) : undefined);
});
await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
const local = '/opt/pw-browsers/chromium', browser = await chromium.launch(existsSync(local) ? { executablePath: local } : { channel: 'chromium' });
let count = 0;
try {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1.25 });
  // Its time stands still until it is asked for: the frames, the clock behind them, and whatever slides.
  await page.addInitScript(() => {
    const usual = requestAnimationFrame.bind(globalThis), clock = performance.now.bind(performance); let waiting: FrameRequestCallback[] = [], now = 0;
    performance.now = () => (film.held ? now : clock());
    Object.assign(globalThis, { film: { held: false, step(ms: number) {
      if (!now) now = clock();
      now += ms;
      const due = waiting; waiting = [];
      for (const one of due) one(now);
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = Number(a.currentTime) + ms; }
    } } });
    globalThis.requestAnimationFrame = (one) => (film.held ? waiting.push(one) : usual((time) => { if (film.held) waiting.push(one); else one(time); }));
  });
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}${PATH}?city=delhi&now=${run}T16:00:00Z`);
  await page.waitForSelector('html[data-ready]');
  await page.locator('.thermometer input').evaluate((e: HTMLInputElement) => { e.value = '19'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('text=Lock my guess'); await page.click('#days-tab');
  // Each page is opened once before it is filmed, so that its files are there.
  await page.click('#build-tab'); await page.waitForSelector('#scored circle', { timeout: 60_000 });
  await page.click('#compare-tab'); await page.waitForSelector('#ranks button'); await page.click('#winners-tab'); await page.click('#forecast-tab');
  await page.addStyleTag({ content: FRAMING }); await page.mouse.move(2, HIGH - 2);
  await page.evaluate(() => { scrollTo(0, 0); film.held = true; });
  await page.waitForTimeout(300);
  const step = (ms: number) => page.evaluate((n) => { film.step(n); }, ms), press = (what: string) => page.locator(what).evaluate((e: HTMLElement) => { e.click(); });
  const take = async (seconds: number, speed = 1) => { for (let i = 0; i < seconds * RATE; i++) { await step((1000 / RATE) * speed); writeFileSync(join(kept, `${String(count++).padStart(4, '0')}.jpg`), await page.screenshot({ type: 'jpeg', quality: 95 })); } };
  // The wind needs a while to draw its first lines.
  for (let i = 0; i < 90; i++) await step(16);
  await press('#run');
  writeFileSync(join(kept, 'poster.png'), await page.screenshot());
  await take(3.2);
  await press('#colour button:nth-child(2)'); await page.waitForTimeout(300);
  await take(1.4);
  await press('#compare-tab'); await page.waitForTimeout(200);
  await take(1.8);
  await press('#ranking-tab');
  await take(1);
  await press('#other-judge button');
  await take(1.8);
  await press('#build-tab');
  await take(1.2);
  await press('fieldset:nth-of-type(2) .text');
  await page.waitForFunction(() => document.querySelectorAll('#scored circle').length === 2, null, { timeout: 60_000, polling: 100 });
  await take(2.4);
} finally { await browser.close(); server.close(); }

const loop = join(root, 'loops/graded-forecast.mp4'), poster = join(root, 'posters/graded-forecast.webp'), quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
execFileSync('ffmpeg', [...quiet, '-framerate', String(RATE), '-i', join(kept, '%04d.jpg'), '-vf', 'scale=800:600:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', loop]);
execFileSync('ffmpeg', [...quiet, '-i', join(kept, 'poster.png'), '-c:v', 'libwebp', '-quality', '86', poster]);
console.log(`${(count / RATE).toFixed(1)} seconds, ${Math.round(statSync(loop).size / 1000)} KB, and a poster of ${Math.round(statSync(poster).size / 1000)} KB. The pictures are in ${kept}.`);
