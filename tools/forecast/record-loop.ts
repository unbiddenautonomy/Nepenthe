/**
 * Records the loop and the poster that the site shows before the room is opened. They come from the built room itself, with
 * one night's real files behind it: two days go by on the map and in the city's strips, then its rain, then which model wins in
 * each city, then the league changes its order when the judge changes, and four hundred trees vote on one forecast. It is filmed a picture at a time, so it is smooth on a slow machine too. Needs ffmpeg.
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
const RATE = 25, WIDE = 800, HIGH = 600;
/** The room without its frame, because the site puts its own window around it. The map fills the left of the picture, and the site folds the top right corner. */
const FRAMING = `main{width:100%;height:100vh;margin:0;padding:0;border-radius:0;box-shadow:none;display:block;overflow:hidden}main::before{content:none!important}
main>*{display:none!important}main:not([data-scene])>#top,main[data-scene=league]>#lab,main[data-scene=trace]>#panel{display:block!important}
.plate{border-radius:0;box-shadow:none;height:100vh}#top>.bar,#time,#trust,#says,#ahead,#legend,.strip.rest,#ahead-on,#won,#bet>:not(h2,.thermometer),.scale,.out,#pick,#go{display:none!important}
.split{grid-template-columns:565px 1fr;border:0;height:100vh}#where{position:static}#map{height:600px;aspect-ratio:auto}#city{padding:50px 14px 0;border-left:1px solid var(--line)}
#bet h2{font-size:21px}.thermometer{margin-top:4px}.said{grid-template-columns:1fr!important;margin-top:10px}#look{margin-top:0;padding-top:12px}
.pin{font-size:15px}.pin:hover,#ranks button:hover{border-color:transparent!important}#lab,#panel{padding:30px 34px!important}#lab>.bar,#lab>.lead,#big-picture,#league>:not(.row:first-child,#ranks),#where-of,#inside{display:none!important}
#lab-title{font-size:30px}#lab .halves{margin-top:22px}#judge button{font-size:17px}#ranks button{min-height:0;height:31px;padding-block:2px;font-size:15px}#ranks :is(small,em){font-size:14px}#panel-title,#panel .row,#panel input,#panel h3,#panel .path,#sum,#panel .told{display:none!important}#panel .inside{zoom:1.42}#panel .inside>p:first-child{font-size:15.5px;max-width:none}#panel .total{font-size:50px}`;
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
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1.6 });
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
  await page.click('text=Lock my bet');
  await page.locator('#lab').scrollIntoViewIfNeeded(); await page.waitForSelector('#big-picture:not([hidden])');
  await page.click('#trace-open'); await page.waitForSelector('#votes path');
  await page.addStyleTag({ content: FRAMING }); await page.mouse.move(2, 598);
  await page.evaluate(() => { document.querySelector('#where')!.scrollIntoView(); film.held = true; });
  await page.waitForTimeout(300);
  const step = (ms: number) => page.evaluate((n) => { film.step(n); }, ms), press = (what: string) => page.locator(what).evaluate((e: HTMLElement) => { e.click(); });
  const show = (scene: string) => page.evaluate((s) => { document.querySelector<HTMLElement>('main')!.dataset['scene'] = s; }, scene);
  const take = async (seconds: number, speed = 1) => { for (let i = 0; i < seconds * RATE; i++) { await step((1000 / RATE) * speed); writeFileSync(join(kept, `${String(count++).padStart(4, '0')}.png`), await page.screenshot()); } };
  // The wind needs a while to draw its first lines.
  for (let i = 0; i < 90; i++) await step(16);
  await press('#play');
  writeFileSync(join(kept, 'poster.png'), await page.screenshot());
  await take(3.2);
  await press('#colour button:nth-child(2)'); await page.waitForTimeout(300);
  await take(1.4);
  await press('#model button:nth-child(5)'); await page.waitForTimeout(200);
  await take(1.6);
  await show('league');
  await take(0.9);
  await press('#judge button:nth-child(2)');
  await take(1.7);
  await show('trace'); await page.waitForTimeout(200);
  await press('#panel .btn.fill');
  await take(2.6, 2.6);
} finally { await browser.close(); server.close(); }

const loop = join(root, 'loops/graded-forecast.mp4'), poster = join(root, 'posters/graded-forecast.webp'), quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
execFileSync('ffmpeg', [...quiet, '-framerate', String(RATE), '-i', join(kept, '%04d.png'), '-vf', 'scale=800:600:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', loop]);
execFileSync('ffmpeg', [...quiet, '-i', join(kept, 'poster.png'), '-c:v', 'libwebp', '-quality', '86', poster]);
console.log(`${(count / RATE).toFixed(1)} seconds, ${Math.round(statSync(loop).size / 1000)} KB, and a poster of ${Math.round(statSync(poster).size / 1000)} KB. The pictures are in ${kept}.`);
