/**
 * Records the loop and the poster that the site shows before the room is opened. They come from the built room itself: an
 * episode with a thali and a spoon, in which a tumbler is put down in the way, so that the plans split. The room is
 * asked for a picture at a time, so the film is smooth on a slow machine too. Needs ffmpeg. Run it again after new weights.
 *   npm run build -w @nepenthe/robot-school && npm run loop -w @nepenthe/robot-school
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { episodeOf, Run } from '../../packages/robot-school/core/episode.ts';
import { writeLink, type Episode } from '../../packages/robot-school/core/link.ts';
import { RADIUS } from '../../packages/robot-school/core/shapes.ts';
import { sideOf, type Point } from '../../packages/robot-school/core/sides.ts';
import { mayTune, SPEC } from '../../packages/robot-school/core/spec.ts';
import { AT } from '../../packages/robot-school/core/world.ts';
import { inTheWay, putDown, write } from '../../packages/robot-school/room/hand.ts';
import type { Probe } from '../../packages/robot-school/room/room.ts';
import { shipped } from '../../packages/robot-school/scripts/golden.ts';
import { withRoom } from './browser.ts';

declare const film: { /** Frames wait until they are asked for. */ held: boolean; step(ms: number): void };

const RATE = 30, SCREEN = 1000 / 60, WIDE = 640, HIGH = 400;
/** The move at which the tumbler is put down. The film shows the first moves and the last ones, and how long its last picture stays, in pictures. */
const DROP = 4, FIRST = 30, LAST = 34, STAYS = 24;
/** The table alone, in the middle of a surface as wide as the picture, with one counter beside it. The site puts its own window around it, folds the top right corner, and writes in the bottom left one. */
const FRAMING = `main{width:100%;height:100vh;margin:0;padding:0;border-radius:0;box-shadow:none}
main::before,.hud::before,.hud::after,.top::before,.top::after{content:none!important}header,.fold,.says,.key,.dress,.panels,.controls>:not(.glass){display:none!important}
.room>.wide,.stage,.controls{display:block!important}.hud{padding:0;border-radius:0;box-shadow:none}.top{height:100vh;border-radius:0;clip-path:none}.table{position:absolute;inset:0 auto 0 50%;width:auto!important;height:100vh;translate:-50% 0}
.controls{position:absolute!important;inset:auto 18px 18px auto;z-index:2}.glass div{min-height:58px;width:92px}.glass div:not(:nth-child(3)){display:none}`;

/** The first checking layout in which the drop has the thirty plans go both ways, and which is over soon and well. */
function chosen(): { episode: Episode; moves: number } {
  const flow = shipped('flow');
  let best: ReturnType<typeof chosen> | null = null, most = 0;
  for (let i = 0; i < 200; i++) {
    const episode = episodeOf({ lesson: 'C', layout: mayTune(SPEC.sets.checking[0] + i), method: 'flow' }), run = new Run(episode, () => flow, 1);
    while (run.move < DROP && !run.over) run.next();
    if (run.over) continue;
    const [x, y] = inTheWay(run.world), change = putDown(run.world, run.move, { body: 'tumbler', x, y, cos: 1, sin: 0, dx: 0, dy: 0 });
    if (!change || !write(episode, change, run.move)) continue;
    run.candidates = SPEC.policy.candidates; const { fan } = run.think(), w = run.world, from: Point = [w[AT.finger]!, w[AT.finger + 1]!], block: Point = [w[AT.tumbler + 1]!, w[AT.tumbler + 2]!], to: Point = [2 * block[0] - from[0], 2 * block[1] - from[1]];
    if (!fan || Math.hypot(block[0] - from[0], block[1] - from[1]) < RADIUS.tumbler + 0.06) continue;
    const many = SPEC.policy.candidates, last = fan.length - many * SPEC.policy.outputs, sides = { left: 0, right: 0 };
    for (let c = 0; c < many; c++) { const side = sideOf([from, ...Array.from({ length: SPEC.policy.plans }, (_, k): Point => [fan[last + c * SPEC.policy.outputs + 2 * k]!, fan[last + c * SPEC.policy.outputs + 2 * k + 1]!])], from, to, block); if (side === 'left' || side === 'right') sides[side]++; }
    run.candidates = 1; while (!run.over) run.next();
    const end = run.outcome(), split = Math.min(sides.left, sides.right);
    if (end.success && end.moves <= 160 && split > most) { most = split; best = { episode, moves: end.moves }; console.log(`Layout ${episode.layout}: ${sides.left} plans to one side and ${sides.right} to the other, done at move ${end.moves}`); if (split >= 12) break; }
  }
  if (!best) throw new Error('No episode split.');
  return best;
}

const { episode, moves } = chosen(), kept = mkdtempSync(join(tmpdir(), 'robot-loop-')); let count = 0;
await withRoom(async (browser, address) => {
  const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1200 / WIDE });
  await page.addInitScript(() => {
    const usual = requestAnimationFrame.bind(globalThis); let waiting: FrameRequestCallback[] = [], now = 0;
    Object.assign(globalThis, { film: { held: true, step(ms: number) { now += ms; const due = waiting; waiting = []; for (const one of due) one(now); } } });
    globalThis.requestAnimationFrame = (one) => (film.held ? waiting.push(one) : usual(one));

  });
  await page.goto(`${address}#${writeLink(episode).replace(/^.*#/, '')}`);
  await page.addStyleTag({ content: FRAMING });
  await page.waitForFunction(() => (globalThis as unknown as { robotSchool: Probe | null }).robotSchool);
  const step = () => page.evaluate((ms) => { film.step(ms); const { move, phase, ended } = (globalThis as unknown as { robotSchool: Probe }).robotSchool; return { move, phase, ended }; }, SCREEN);
  const take = async () => { const picture = await page.screenshot({ type: 'png' }); writeFileSync(join(kept, `${String(count++).padStart(4, '0')}.png`), picture); return picture; };
  let now = await step(), poster = false;
  while (!now.ended) {
    if (now.move < FIRST || now.move >= moves - LAST) {
      const picture = await take();
      if (!poster && now.move > DROP && now.phase === 'moving') { poster = true; writeFileSync(join(kept, 'poster.png'), picture); }
    }
    for (let i = 0; i < 60 / RATE && !now.ended; i++) now = await step();
  }
  for (let i = 0; i < STAYS; i++) await take();
});

const root = fileURLToPath(new URL('../../', import.meta.url)); mkdirSync(join(root, 'loops'), { recursive: true });
const loop = join(root, 'loops/robot-school.mp4'), poster = join(root, 'posters/robot-school.webp'), quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
execFileSync('ffmpeg', [...quiet, '-framerate', String(RATE), '-i', join(kept, '%04d.png'), '-vf', 'scale=960:600:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', loop]);
execFileSync('ffmpeg', [...quiet, '-i', join(kept, 'poster.png'), '-c:v', 'libwebp', '-quality', '88', poster]);
console.log(`${(count / RATE).toFixed(1)} seconds, ${Math.round(statSync(loop).size / 1000)} KB, and a poster of ${Math.round(statSync(poster).size / 1000)} KB. The pictures are in ${kept}.`);
