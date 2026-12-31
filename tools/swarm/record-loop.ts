/**
 * Records the loop and the poster that the site shows before the room is opened. They come from the built room itself:
 * a dog's swarm learns on the twin, and three times on the way the generation that it has just learned is played, a picture
 * at a time, so the film is smooth on a slow machine too. Needs ffmpeg.
 *   npm run build -w @nepenthe/swarm-school && node tools/swarm/record-loop.ts
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import type { Room } from '../../packages/swarm-school/room/main.ts';
import { withBrowser } from './browser.ts';

declare const room: Room;
declare const film: { /** Frames wait until they are asked for. */ held: boolean; step(ms: number): void };

/** The generations that are shown, and from which second to which. The room can go back to the first and to every eighth after it. */
const SCENES = [{ generation: 1, from: 0.3, to: 1.9 }, { generation: 17, from: 0.4, to: 2.9 }, { generation: 41, from: 0.3, to: 4 }] as const;
const RATE = 30, SCREEN = 1000 / 60, WIDE = 640, HIGH = 480;
/** Where in the last scene the poster is taken, in seconds. */
const POSTER = 2.95;
/** The field alone, to the edges, because the site puts its own window around it, and the counters on the wall. The site cuts a little off the top and the bottom, and folds the top right corner. */
const FRAMING = `main{width:100%;height:100vh;margin:0;padding:0;border-radius:0;box-shadow:none}
main::before,.hud::before,.hud::after{content:none!important}header,.fold,#under,#notice,#dock,#solo,#tools,#charts,#panels,#board,#panel,#dress{display:none!important}
#stage{gap:0}.frame{padding:0;border-radius:0}#field{height:100vh;border-radius:0;clip-path:none}
#counters{position:absolute;inset:52px 22px auto;z-index:2}.bay i{top:36%;height:34%}.bay b{top:31%}`;

const root = fileURLToPath(new URL('../../', import.meta.url)), home = join(root, 'public'), TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };
const kept = mkdtempSync(join(tmpdir(), 'swarm-loop-')); let count = 0;

await withBrowser((path) => { const file = join(home, path.endsWith('/') ? `${path}index.html` : path); return existsSync(file) && statSync(file).isFile() ? { type: TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream', body: readFileSync(file) } : null; }, async (browser, address) => {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1280 / WIDE });
  await page.addInitScript(() => {
    const usual = requestAnimationFrame.bind(globalThis); let waiting: FrameRequestCallback[] = [], now = 0;
    Object.assign(globalThis, { film: { held: false, step(ms: number) { now += ms; const due = waiting; waiting = []; for (const one of due) one(now); } } });
    globalThis.requestAnimationFrame = (one) => (film.held ? waiting.push(one) : usual((time) => { now = time; if (film.held) waiting.push(one); else one(time); }));
  });
  await page.goto(`${address}/play/swarm-school/`); await page.addStyleTag({ content: FRAMING });
  await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('#play')!.click());
  /** One frame of the room's own, and then everything it asked the other thread for. */
  const step = () => page.evaluate(async (ms) => { film.step(ms); await (room.lesson!.replay as unknown as { state(): Promise<unknown> }).state(); const { at = 0, generation = 0 } = room.lesson!.showing ?? {}; return { at, generation }; }, SCREEN);

  for (const { generation, from, to } of SCENES) {
    await page.waitForFunction((n) => (room.lesson?.curve.length ?? 0) >= n, generation, { timeout: 300_000 });
    await page.evaluate((g) => { film.held = true; room.lesson!.show(g); }, generation);
    // The replay that was on the screen makes way at the next frame.
    let now = await step();
    for (let waited = 0; now.at > 100 || now.generation !== generation; waited++) { if (waited > 600) throw new Error(`The room did not go back to generation ${generation}. It shows ${now.generation}.`); now = await step(); }
    const take = (seconds: number) => Math.round(seconds / SPEC.world.dt);
    while (now.at < take(from)) now = await step();
    let poster = generation === SCENES.at(-1)!.generation;
    while (now.at < take(to) && now.generation === generation) {
      const picture = await page.screenshot({ type: 'png' }); writeFileSync(join(kept, `${String(count++).padStart(4, '0')}.png`), picture);
      if (poster && now.at >= take(POSTER)) { poster = false; writeFileSync(join(kept, 'poster.png'), picture); }
      for (let i = 0; i < 60 / RATE; i++) now = await step();
    }
    await page.evaluate(() => { film.held = false; film.step(0); });
    console.log(`Generation ${generation}, ${count} pictures so far`);
  }
}, false);

mkdirSync(join(root, 'loops'), { recursive: true });
const loop = join(root, 'loops/swarm-school.mp4'), poster = join(root, 'posters/swarm-school.webp'), quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
execFileSync('ffmpeg', [...quiet, '-framerate', String(RATE), '-i', join(kept, '%04d.png'), '-vf', 'scale=720:540:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', loop]);
execFileSync('ffmpeg', [...quiet, '-i', join(kept, 'poster.png'), '-c:v', 'libwebp', '-quality', '86', poster]);
console.log(`${(count / RATE).toFixed(1)} seconds, ${Math.round(statSync(loop).size / 1000)} KB, and a poster of ${Math.round(statSync(poster).size / 1000)} KB. The pictures are in ${kept}.`);
