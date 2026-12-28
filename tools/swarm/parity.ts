/**
 * Checks the shaders against the CPU twin, on Chromium's software GPU.
 *   npm run parity -w @nepenthe/swarm-school
 */
import { benchBody } from '../../packages/swarm-school/zoo/bench-body.ts';
import { house } from '../../packages/swarm-school/zoo/house.ts';
import { bundle, pageOf, withPage } from './browser.ts';
import { candidates } from './candidates.ts';
import { gaitNumbers } from './gaits.ts';
import type { Checks } from './parity-page.ts';
import { onEveryCore } from './pool.ts';
import type { Job, RunRecord } from './record.ts';

declare const checks: Checks;
const SEEDS = 10, N = 256, LIMIT = 60, seconds = (from: number) => `${((performance.now() - from) / 1000).toFixed(0)} seconds`;
const kite = candidates.find((b) => b.id === 'kite')!, dog = candidates.find((b) => b.id === 'dog')!, html = pageOf(await bundle(new URL('./parity-page.ts', import.meta.url)));
let good = true;
const say = (ok: boolean, text: string) => { good &&= ok; console.log(`${ok ? 'pass' : 'FAIL'}  ${text}`); };

const began = performance.now(), { found, wrong, adapter } = await withPage(html, (page) => page.evaluate((b) => checks.parity(b), [kite, dog, benchBody]));
console.log(`On ${adapter || 'an adapter with no name'}, ${seconds(began)}`);
for (const c of found) say(c.ok, `${c.name}: ${c.found}`);
for (const message of wrong) say(false, `The GPU complained: ${message}`);

const here = house.map(gaitNumbers), there = await withPage(html, (page) => page.evaluate(() => checks.gaits()));
say(JSON.stringify(here) === JSON.stringify(there), `The gait of ${house.length} trained creatures, measured in Node and in the browser: ${here.flat().filter((n, i) => n === there.flat()[i]).length} of ${here.flat().length} numbers are the same to the bit`);

// Learning from start to finish on both, seed by seed. A run that never gets there counts as one past the limit.
const middleHalf = (all: readonly number[]) => { const s = all.toSorted((a, b) => a - b), at = (q: number) => { const i = (s.length - 1) * q, low = Math.floor(i); return s[low]! + (s[Math.min(low + 1, s.length - 1)]! - s[low]!) * (i - low); }; return [at(0.25), at(0.75)] as const; };
const learning = performance.now(), seeds = Array.from({ length: SEEDS }, (_, i) => i + 1), ours: number[] = [], theirs: number[] = [];
await withPage(html, async (page) => { for (const seed of seeds) ours.push((await page.evaluate(([body, s, n, most]) => checks.learn(body, s, n, most), [kite, seed, N, LIMIT] as const)) ?? LIMIT + 1); });
await onEveryCore<Job, RunRecord>(new URL('./learn.ts', import.meta.url), seeds.map((seed) => ({ body: kite, floor: { kind: 'flat' }, brain: 'network', method: 'ars', n: N, seed, generations: LIMIT, untilHalfWalks: true, checkpoints: false })), (r) => { theirs[r.seed - 1] = r.reached ?? LIMIT + 1; });
const [low, high] = middleHalf(ours), [from, to] = middleHalf(theirs);
say(low <= to && from <= high, `Learning over ${SEEDS} seeds of ${N}: the middle half of the runs walk at generations ${low} to ${high} on the GPU, and ${from} to ${to} on the twin. ${ours.filter((g, i) => g === theirs[i]).length} of ${SEEDS} seeds walk at the very same generation. ${seconds(learning)}`);
// The learner and its replay side by side, with the device taken away once.
const two = performance.now(), { proven, lost, kept, rebuilt, generation, trouble } = await withPage(html, (page) => page.evaluate((b) => checks.lesson(b, 64, 16), kite));
say(proven.length > 2 && proven.every(([, same]) => same), `Two clocks: ${proven.length} replays had the learner's scores to the bit, for generations ${proven.map(([g]) => g).join(', ')}. ${seconds(two)}`);
say(rebuilt?.generation === 5 && rebuilt.same, `Generation 5, rebuilt from its checkpoint at generation ${generation}: ${rebuilt?.same ? 'the same scores to the bit' : 'different scores'}`);
say(!trouble && kept && lost.from === 9, `The device was taken away at generation ${lost.at}, and learning went on from generation ${lost.from}${trouble ? `. Then: ${trouble}` : ''}`);
process.exitCode = good ? 0 : 1;
