import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draw } from '../core/layout.ts';
import { MOST_CHANGES, readLink, REFUSALS, writeLink, type Episode, type Refusal } from '../core/link.ts';
import { cosineOfTurn, f32, logOfPart } from '../core/maths.ts';
import { candidateKey, coin, noise, noiseAt, pcg, stream } from '../core/rng.ts';
import { disc, gap, RADIUS, shapeOf, shapesOn, SPOON, spoonAt, wallGap } from '../core/shapes.ts';
import { checkingLayouts, has, LESSONS, mayTune, METHODS, setOf, SPEC, STEPS } from '../core/spec.ts';
import { apply, distances, inPlace, settle, shove, succeeded } from '../core/task.ts';
import { AT, blank, fingerprintOf, present, put, snapshot } from '../core/world.ts';
import { checkAll, checkFile, checkTuner } from '../scripts/check-rules.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);

test('the hash and the noise match the same sums done in C with the PCG library\'s own code', () => {
  assert.deepEqual([0, 1, 2, 42, 0x9e3779b9, 0xffffffff].map(pcg), [129708002, 2831084092, 2055130248, 1223963391, 2419168863, 3861530882]);
  // Seed, move, candidate, place, then the key and the noise.
  for (const [seed, move, candidate, j, key, value] of [[0, 0, 0, 0, 2145236065, 1.011891315], [7, 3, 2, 1, 382861113, -1.738548132], [4294967295, 100, 2047, 1289, 2779199051, 1.500246202], [12345, 1, 1, 0, 2169997610, 0.229620119]] as const) {
    assert.equal(pcg((candidateKey(seed, move, candidate) + j) >>> 0), key);
    near(noise(seed, move, candidate, j), value, 2e-6, `noise ${[seed, move, candidate, j].join()}`);
  }
});

test('a million Gaussians have the right mean, spread and shape', () => {
  let sum = 0, squares = 0, fourth = 0, beyond2 = 0, most = 0, last = 0, along = 0;
  const N = 1_000_000;
  for (let i = 0; i < N; i++) {
    // The way the room asks for them: 32 numbers for each of thirty candidates, at every eighth move.
    const plan = Math.floor(i / 960), n = noiseAt(candidateKey(7 + Math.floor(plan / 38), 8 * (plan % 38), Math.floor(i / 32) % 30), i % 32);
    sum += n; squares += n * n; fourth += n ** 4; if (Math.abs(n) > 2) beyond2++; most = Math.max(most, Math.abs(n)); along += n * last; last = n;
  }
  near(sum / N, 0, 0.005, 'mean'); near(squares / N, 1, 0.01, 'variance'); near(fourth / N, 3, 0.05, 'fourth moment');
  near(beyond2 / N, 0.0455, 0.001, 'share beyond two'); near(along / N, 0, 0.005, 'neighbours');
  assert.ok(most > 4 && most < 5.78, `largest ${most}`);
});

test('the noise\'s own maths agrees with the reference functions', () => {
  for (let i = 0; i <= 20000; i++) near(cosineOfTurn(f32(i / 20000)), Math.cos((2 * Math.PI * i) / 20000), 5e-7, `cosine of ${i} / 20000`);
  for (let i = 0; i < 5000; i++) { const n = 1 + (pcg(i) >>> 9) * 2; near(logOfPart(n) / Math.log(n / 2 ** 24), 1, 3e-7, `log of ${n}`); }
});

test('gaps between shapes agree with points sampled around their edges', () => {
  const next = stream(3), edge = (s: ReturnType<typeof disc>) => s.shape === 'disc' ? Array.from({ length: 360 }, (_, i) => [s.x + s.r * Math.cos(i * Math.PI / 180), s.y + s.r * Math.sin(i * Math.PI / 180)] as const)
    : [...Array.from({ length: 201 }, (_, i) => i / 100 - 1).flatMap((t) => [-1, 1].map((side) => [s.x + t * SPOON.half * s.cos - side * SPOON.thick * s.sin, s.y + t * SPOON.half * s.sin + side * SPOON.thick * s.cos] as const)),
      ...Array.from({ length: 180 }, (_, i) => i * Math.PI / 90).flatMap((a) => [[s.x + SPOON.bowlAt * s.cos + SPOON.bowl * Math.cos(a), s.y + SPOON.bowlAt * s.sin + SPOON.bowl * Math.sin(a)] as const, ...[-1, 1].map((end) => [s.x + end * SPOON.half * s.cos + SPOON.thick * Math.cos(a), s.y + end * SPOON.half * s.sin + SPOON.thick * Math.sin(a)] as const)])];
  const any = (kind: number) => { const a = next() * 2 * Math.PI, x = next(), y = next(); return kind ? spoonAt(x, y, Math.cos(a), Math.sin(a)) : disc(x, y, 0.02 + 0.08 * next()); };
  let apart = 0;
  for (let i = 0; i < 600; i++) {
    const a = any(i % 2), b = any(i % 3 ? 1 : 0), g = gap(a, b);
    near(g, gap(b, a), 1e-12, 'the other way round');
    if (g <= 0.002) continue;
    apart++;
    let least = Infinity; for (const [x, y] of edge(a)) for (const [u, v] of edge(b)) least = Math.min(least, (x - u) ** 2 + (y - v) ** 2);
    near(Math.sqrt(least), g, 0.002, `gap ${i}`);
  }
  assert.ok(apart > 300);
  assert.equal(gap(spoonAt(0.5, 0.5, 1, 0), spoonAt(0.5, 0.5, 0, 1)) < 0, true, 'crossed spoons overlap');
  near(wallGap(spoonAt(0.1, 0.5, -1, 0)), 0.02, 1e-12, 'bowl to the left wall');
});

test('in 10,000 layouts of each lesson everything is clear of everything else, and no task is done before it starts', () => {
  const { clear, wall, tumbler } = SPEC.layout;
  for (const lesson of LESSONS) {
    const ways = { thali: 0, finger: 0, nothing: 0 };
    for (let n = 0; n < 10000; n++) {
      const { world, tumbler: way } = draw(lesson, n), shapes = shapesOn(world), goal = disc(world[AT.thaliGoal]!, world[AT.thaliGoal + 1]!, RADIUS.thali), rest = spoonAt(world[AT.spoonGoal]!, world[AT.spoonGoal + 1]!, world[AT.spoonGoal + 2]!, world[AT.spoonGoal + 3]!);
      assert.deepEqual(shapes.map(([body]) => body), ['finger', 'thali', 'spoon', 'tumbler'].filter((b) => b === 'finger' || has(lesson, b as 'thali')));
      for (const [i, [a, shape]] of shapes.entries()) {
        assert.ok(wallGap(shape) >= (a === 'finger' ? clear : wall), `${lesson}${n}: ${a} and the wall`);
        for (const [b, other] of shapes.slice(i + 1)) assert.ok(gap(shape, other) >= (b === 'tumbler' && a !== 'finger' ? tumbler : clear), `${lesson}${n}: ${a} and ${b}`);
        if (a !== 'finger' && a !== 'thali') assert.ok(gap(shape, goal) >= clear, `${lesson}${n}: ${a} on the thali's outline`);
        if (a !== 'finger' && has(lesson, 'spoon')) assert.ok(gap(shape, rest) >= clear, `${lesson}${n}: ${a} on the spoon's outline`);
      }
      assert.ok(gap(goal, rest) > 2 * RADIUS.finger + 0.02, 'the fingertip fits between the outlines');
      assert.ok(wallGap(goal) > 0.1 && wallGap(rest) > 0.1);
      near(Math.hypot(world[AT.spoonGoal + 2]!, world[AT.spoonGoal + 3]!), 1, 1e-12, 'the outline\'s direction');
      assert.equal(inPlace(world), false); assert.ok(world[AT.thaliFar]! >= 0.25);
      if (way) ways[way]++;
    }
    if (has(lesson, 'tumbler')) for (const [way, many] of Object.entries(ways)) near(many / 10000, 1 / 3, 0.02, `${lesson}: a tumbler in the way of ${way}`);
  }
  assert.equal(fingerprintOf(draw('D', 12).world), fingerprintOf(draw('D', 12).world));
  assert.notEqual(fingerprintOf(draw('D', 12).world), fingerprintOf(draw('D', 13).world));
});

test('the three sets of layouts do not meet, and the test is locked to anything that tunes', () => {
  assert.deepEqual([0, 99999, 100000, 100399, 100400, 199999, 200000, 200499, 200500].map(setOf), ['teaching', 'teaching', 'checking', 'checking', null, null, 'test', 'test', null]);
  assert.deepEqual(LESSONS.map((l) => checkingLayouts(l)[0]), [100000, 100100, 100200, 100300]);
  assert.equal(mayTune(100399), 100399);
  for (const n of [200000, 200499, 999999]) assert.throws(() => mayTune(n), /belongs to the test/);
  assert.throws(() => mayTune(-1)); assert.throws(() => mayTune(0.5));
});

test('success needs both ends of the spoon, and the tumbler upright', () => {
  const { world: w } = draw('D', 1), g = AT.thaliGoal;
  put(w, 'thali', w[g]! + 0.019, w[g + 1]!); put(w, 'spoon', w[g + 2]!, w[g + 3]!, w[g + 4]!, w[g + 5]!);
  assert.ok(inPlace(w));
  const turned = (degrees: number) => { const a = (degrees * Math.PI) / 180, c = w[g + 4]!, s = w[g + 5]!; put(w, 'spoon', w[g + 2]!, w[g + 3]!, c * Math.cos(a) - s * Math.sin(a), c * Math.sin(a) + s * Math.cos(a)); return inPlace(w); };
  assert.deepEqual([17, -17, 19, 180].map(turned), [true, true, false, false]);
  turned(0); near(distances(w).spoon, 0, 1e-12, 'spoon');
  put(w, 'thali', w[g]! + 0.021, w[g + 1]!); assert.equal(inPlace(w), false);
  put(w, 'thali', w[g]!, w[g + 1]!); w[AT.tipped] = 1; assert.equal(inPlace(w), false);
  w[AT.held] = 4; assert.equal(succeeded(w), false); w[AT.held] = 5; assert.equal(succeeded(w), true);
});

test('a thing put down lands where a link will put it, and never on another', () => {
  const next = stream(11);
  let nudged = 0;
  for (let i = 0; i < 4000; i++) {
    const { world } = draw('D', i % 400), body = (['thali', 'spoon', 'tumbler'] as const)[i % 3]!, x = next() * 1.2 - 0.1, y = next() * 1.2 - 0.1, change = settle(world, 0, body, x, y, next() - 0.5, next() - 0.5)!;
    assert.ok(change); nudged += Math.hypot(change.x - x, change.y - y) > 1e-4 ? 1 : 0;
    assert.ok(apply(world, change), 'a change that the page made is taken as it is');
    const shape = shapeOf(world, body);
    assert.ok(wallGap(shape) >= 0); for (const [b, other] of shapesOn(world, body)) assert.ok(gap(shape, other) >= 0, `${body} on ${b}`);
  }
  assert.ok(nudged > 500 && nudged < 4000);
  // What a link asks for may be anywhere. It is moved to the nearest free place.
  const { world } = draw('B', 5), thali = shapeOf(world, 'thali');
  assert.equal(apply(world, { move: 0, body: 'tumbler', present: true, x: thali.x, y: thali.y, cos: 1, sin: 0 }), false);
  assert.ok(gap(shapeOf(world, 'tumbler'), thali) >= 0);
  assert.equal(apply(world, { move: 0, body: 'tumbler', present: false, x: 0, y: 0, cos: 1, sin: 0 }), true); assert.equal(present(world, 'tumbler'), false);
  for (const far of SPEC.shove.far) { const before = snapshot(world), c = shove(world, 5, far)!; near(Math.hypot(c.x - before[AT.thali + 1]!, c.y - before[AT.thali + 2]!), far, 0.02, 'the shove'); }
});

const some = (seed: number): Episode => {
  const next = stream(seed), pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!, lesson = pick(LESSONS), method = pick(METHODS), moves = Array.from({ length: Math.floor(next() * 21) }, () => Math.floor(next() * 300)).sort((a, b) => a - b);
  const e: Episode = { lesson, layout: Math.floor(next() * SPEC.sets.end), method, steps: pick(STEPS[method]), carries: 1 + Math.floor(next() * 16), seed: Math.floor(next() * 4294967296), changes: [], switches: [] };
  for (const move of moves) {
    if (next() < 0.2) { const to = pick(METHODS); e.switches.push({ move, method: to, steps: pick(STEPS[to]) }); continue; }
    const body = pick(has(lesson, 'spoon') ? (['thali', 'spoon', 'tumbler'] as const) : (['thali', 'tumbler'] as const)), a = next() * 7;
    e.changes.push(body === 'tumbler' && next() < 0.3 ? { move, body, present: false, x: 0, y: 0, cos: 1, sin: 0 } : settle(draw('D', 0).world, move, body, next(), next(), Math.cos(a), Math.sin(a))!);
  }
  return e;
};
test('a thousand random episodes survive a link and back, to the last bit', () => {
  let longest = 0;
  for (let i = 0; i < 1000; i++) {
    const e = some(i), link = writeLink(e), read = readLink(link);
    assert.ok(read.ok, read.ok ? '' : read.says);
    assert.deepEqual(read.episode, e); assert.equal(writeLink(read.episode), link);
    longest = Math.max(longest, link.length);
  }
  assert.ok(longest < 700, `the longest link has ${longest} characters`);
});

test('each kind of broken link is refused by name', () => {
  const change = { body: 'tumbler', present: true, x: 0.25, y: 0.5, cos: 1, sin: 0 } as const;
  const good: Episode = { lesson: 'B', layout: 7, method: 'flow', steps: 4, carries: 8, seed: 99, changes: [{ move: 20, ...change }, { move: 90, ...change }], switches: [{ move: 30, method: 'diffusion', steps: 16 }] };
  const bytes = [...Buffer.from(writeLink(good).slice(3), 'base64url')], text = (b: readonly number[]) => `#e=${Buffer.from(b).toString('base64url')}`, put = (at: number, ...n: number[]) => bytes.map((old, i) => (i >= at && i < at + n.length ? n[i - at]! : old));
  // 1 version, 1 lesson, method and steps, 1 carried, 4 layout, 4 seed, 1 count. Then twelve bytes a change: the tumbler from 12, the switch from 24, the tumbler from 36.
  const broken: [string, Refusal][] = [
    ['', 'empty'], ['#e=', 'empty'], ['#e=AQ!!', 'letters'], [text(put(0, 2)), 'version'], [text([1]), 'short'], [text(bytes.slice(0, 20)), 'short'], ...[1, 2, 3].map((cut): [string, Refusal] => [writeLink(good).slice(0, -cut), 'short']), [text([...bytes, 0]), 'long'],
    [text(put(1, 1 | (4 << 4))), 'steps'], [text(put(1, 1 | (7 << 4))), 'steps'], [text(put(35, 1)), 'steps'], [text(put(2, 0)), 'carries'], [text(put(2, 17)), 'carries'], [text(put(3, 0, 15, 66, 64)), 'layout'], [text(put(11, MOST_CHANGES + 1)), 'many'],
    [text(put(12, 0, 31)), 'order'], [text(put(36, 1, 44)), 'move'], [text(put(14, 5)), 'body'], [text(put(14, 7)), 'body'], [text(put(14, 12)), 'body'], [text(put(14, 14)), 'body'], [text(put(14, 0)), 'away'], [text(put(19, 128, 0, 128, 0)), 'direction'],
  ];
  assert.ok(readLink(text(bytes)).ok); assert.ok(readLink(text(put(3, 0, 15, 66, 63))).ok);
  for (const [link, why] of broken) { const read = readLink(link); assert.ok(!read.ok, `${why}: ${link}`); assert.equal(read.why, why); assert.equal(read.says, REFUSALS[why]); }
  assert.equal(new Set(broken.map(([, why]) => why)).size, Object.keys(REFUSALS).length);
  // Whatever arrives, the reader answers.
  const next = stream(5);
  for (let i = 0; i < 20000; i++) readLink(text(bytes.slice(0, Math.floor(next() * 60)).map((n) => (next() < 0.1 ? Math.floor(next() * 256) : n))));
});

test('a coin asked twice falls the same way, and falls evenly', () => {
  assert.equal(coin(5, 1), coin(5, 1));
  let low = 0; for (let i = 0; i < 10000; i++) if (coin(i, 1) < 0.5) low++;
  near(low / 10000, 0.5, 0.02, 'the coin');
  assert.equal(blank().length, 42);
});

test('the build rules hold, and catch each break', () => {
  assert.deepEqual(checkAll(), []);
  const caught = (name: string, text: string, words: RegExp) => assert.match(checkFile(name, text).join('\n'), words);
  caught('core/a.ts', 'export const a = Math.random();', /not seeded/); caught('core/a.ts', 'export const a = Math.sin(1);', /Math\.sin/); caught('core/a.ts', 'export const a = (b: number) => b ** 2;', /\*\*/);
  caught('core/a.ts', 'export const a = Date.now();', /Date/); caught('core/a.ts', "import { x } from '../room/x.ts';", /may only import/); caught('core/a.ts', 'export const a = WebAssembly;', /WebAssembly/);
  assert.deepEqual(checkFile('core/kernel.ts', 'export const a = WebAssembly;'), []);
  assert.match(checkTuner('tools/robot/x.ts', 'play(layout)').join(), /mayTune/); assert.deepEqual(checkTuner('tools/robot/x.ts', 'play(mayTune(layout))'), []);
});
