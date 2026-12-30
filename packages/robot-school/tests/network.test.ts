import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { play, episodeOf } from '../core/episode.ts';
import { bench, plainDense } from '../core/kernel.ts';
import { start } from '../core/layout.ts';
import { facing, FIRST, fromNet, MIRRORED, observe, PAIRS, SEEN, TABLE_PAIRS, toNet } from '../core/observe.ts';
import { levelsFor, Policy, readWeights } from '../core/policy.ts';
import { gaussians } from '../scripts/made-up.ts';
import { SPEC, SPEC_HASH } from '../core/spec.ts';
import { AT } from '../core/world.ts';
import { bigWords, recordedBig, recordedWords, words } from '../scripts/golden.ts';
import { kernelText } from '../scripts/build-kernel.ts';
import { madeUpWeights } from '../scripts/made-up.ts';
import { specJson } from '../scripts/spec-json.ts';

test('the kernel that ships is the one that is written, and train/spec.json is the spec', async () => {
  assert.equal(readFileSync(new URL('../core/kernel-bytes.ts', import.meta.url), 'utf8'), await kernelText());
  assert.equal(readFileSync(new URL('../train/spec.json', import.meta.url), 'utf8'), specJson());
  assert.ok(FIRST + SEEN <= SPEC.policy.inputs);
  assert.equal(2 * (PAIRS.length + TABLE_PAIRS.length) + 2 + 6, SEEN);
});

test('the fast kernel and its plain twin agree to the bit on 1,000 random layers', () => {
  const next = gaussians(5);
  for (let n = 0; n < 1000; n++) {
    const nIn = 16 * (1 + (n % 6)), nOut = 1 + ((n * 7) % 40), batch = 1 + (n % 5), clamp = n % 2 === 0;
    const weights = Float32Array.from({ length: nIn * nOut }, next), bias = Float32Array.from({ length: nOut }, next), x = Float32Array.from({ length: nIn * batch }, () => next() * (n % 3 ? 1 : 1e-3)), y = new Float32Array(nOut * batch);
    const fast = bench([{ in: nIn, out: nOut, weights, bias }], [nIn, nOut], batch); assert.ok(fast.fast);
    fast.rows[0]!.set(x); fast.dense(0, 0, 1, batch, clamp); plainDense(x, weights, bias, y, nIn, nOut, batch, clamp);
    assert.deepEqual(new Uint32Array(fast.rows[1]!.slice().buffer), new Uint32Array(y.buffer), `layer ${n}`);
    if (clamp) assert.ok(y.every((v) => v >= 0));
  }
});

test('every method plays the same episode with the fast arithmetic and the plain, and with one candidate or thirty', () => {
  for (const method of ['flow', 'diffusion', 'regression'] as const) {
    const file = madeUpWeights(method), quick = new Policy(readWeights(file)), slow = new Policy(readWeights(file), 10, true); assert.ok(quick.fast && !slow.fast);
    const e = episodeOf({ lesson: 'D', layout: 100300, method, steps: 4 }), short = (actor: Policy, candidates: number) => { const w = start('D', 100300); return actor.plan(w, w, { seed: 9, move: 16, steps: 4, candidates }); };
    assert.deepEqual(play(e, quick), play(e, slow)); assert.deepEqual(play(e, quick), play(e, quick));
    const one = short(quick, 1), many = short(quick, 30);
    assert.deepEqual(one.moves, many.moves, 'candidate 0 does not depend on the others'); assert.equal(one.fan, undefined);
    if (method !== 'regression') { assert.equal(many.fan!.length, 5 * 30 * 32); assert.deepEqual(many.fan!.slice(4 * 30 * 32, 4 * 30 * 32 + 32), many.moves, 'the fan ends at the plan'); }
  }
});

test('what the policy sees: everything from the fingertip, and nothing where nothing is', () => {
  const now = start('B', 3), before = now.slice(), row = new Float32Array(SEEN), again = new Float32Array(SEEN); before[AT.finger]! -= 0.05;
  observe(before, now, row);
  // Lengths, because the numbers are told as the fingertip faces.
  const far = (i: number, want: number) => assert.ok(Math.abs(Math.hypot(row[i]!, row[i + 1]!) - want) < 1e-6, `pair ${i} is ${Math.hypot(row[i]!, row[i + 1]!)} long, not ${want}`), way = (x: number, y: number) => 3 * Math.hypot(now[x]! - now[y]!, now[x + 1]! - now[y + 1]!);
  far(0, 0.5); far(2, way(AT.thali + 1, AT.finger)); far(10, way(AT.tumbler + 1, AT.finger)); far(14, way(AT.thaliGoal, AT.thali + 1)); far(32, 1);
  const { nearest } = facing(now), ahead = nearest === 0 ? 2 : 10; assert.ok(row[ahead]! > 0 && Math.abs(row[ahead + 1]!) < 1e-6, 'what is nearest lies straight ahead');
  for (const i of [6, 7, 8, 9, 16, 17, 18, 19, 20, 21, 22, 23, 28, 29, 36, 37, 38, 39]) assert.equal(row[i], 0, 'no spoon'); assert.deepEqual([...row.slice(40)], [1, 0, 1, nearest === 0 ? 1 : 0, 0, nearest === 2 ? 1 : 0]);
  // The same scene a little further along looks the same, but for where on the table it is.
  for (const w of [before, now]) for (const at of [AT.finger, AT.thali + 1, AT.tumbler + 1, AT.thaliGoal]) w[at]! += 0.0625;
  observe(before, now, again); for (let i = 0; i < SEEN; i++) if (i !== 34) assert.ok(Math.abs(row[i]! - again[i]!) < 1e-6, `number ${i}`);
});

test('a table that is turned or mirrored is seen as training turns its rows, and a plan comes back from the network as it went in', () => {
  const quarter = (rows: Float32Array, pairs: readonly number[], swap: boolean, down: 1 | -1) => { for (const i of pairs) { const x = rows[i]!, y = rows[i + 1]! * down; rows[i] = swap ? -y : x; rows[i + 1] = swap ? x : y; } };
  for (const lesson of ['B', 'D'] as const) for (const swap of [false, true]) for (const down of [1, -1] as const) {
    const now = start(lesson, 5), before = now.slice(), plan = Float64Array.from({ length: 32 }, (_, i) => 0.3 + ((i * 7) % 11) / 25); before[AT.finger]! -= 0.03; before[AT.thali + 1]! += 0.01; before[AT.spoon + 1]! -= 0.02; before[AT.spoon + 3]! += 0.001;
    const turn = (w: Float64Array, at: number, middle: number) => { const x = w[at]! - middle, y = (w[at + 1]! - middle) * down; w[at] = (swap ? -y : x) + middle; w[at + 1] = (swap ? x : y) + middle; };
    const other = (w: Float64Array) => { const o = w.slice(); for (const at of [AT.finger, AT.thali + 1, AT.spoon + 1, AT.tumbler + 1, AT.thaliGoal, AT.spoonGoal]) turn(o, at, 0.5); for (const at of [AT.spoon + 3, AT.spoonGoal + 2]) turn(o, at, 0); return o; };
    const want = new Float32Array(SEEN), got = new Float32Array(SEEN), wantPlan = new Float32Array(32), gotPlan = new Float32Array(32), turnedPlan = plan.slice(), back = new Float32Array(32); for (let i = 0; i < 32; i += 2) turn(turnedPlan, i, 0.5);
    observe(before, now, want); toNet(now, plan, wantPlan); fromNet(now, wantPlan, back); observe(other(before), other(now), got); toNet(other(now), turnedPlan, gotPlan);
    quarter(want, PAIRS, false, down); quarter(want, TABLE_PAIRS, swap, down); quarter(wantPlan, Array.from({ length: 16 }, (_, k) => 2 * k), false, down); for (const i of MIRRORED) want[i]! *= down;
    want.forEach((v, i) => assert.ok(Math.abs(v - got[i]!) < 1e-5, `${lesson} ${swap} ${down}: number ${i}`)); wantPlan.forEach((v, i) => assert.ok(Math.abs(v - gotPlan[i]!) < 1e-5)); back.forEach((v, i) => assert.ok(Math.abs(v - plan[i]!) < 1e-6));
  }
});

test('the levels that diffusion visits start at the noisiest and are as many as were asked for', () => {
  for (const k of [2, 4, 8, 16, 100]) { const l = levelsFor(k); assert.equal(l.length, k); assert.ok(l.every((v, i) => Number.isInteger(v) && v >= 0 && v < 100 && (!i || v < l[i - 1]!))); }
});

test('a weights file that is broken, cut short or made for other rules is refused with a sentence', () => {
  const good = madeUpWeights('flow'), text = (f: () => unknown) => { try { f(); } catch (e) { return (e as Error).message; } return ''; };
  assert.equal(readWeights(good).head.spec, SPEC_HASH);
  assert.match(text(() => readWeights(good.slice(0, 3))), /begin like one/); assert.match(text(() => readWeights(good.slice(0, 40))), /cut short/); assert.match(text(() => readWeights(good.slice(0, -4))), /not as long/);
  assert.match(text(() => readWeights(madeUpWeights('flow', { spec: 'other' }))), /other rules/); assert.match(text(() => readWeights(madeUpWeights('flow', { inputs: 64 }))), /another shape/);
});

test('the weights that ship play the same twenty episodes that were recorded, and fit their budget', () => {
  assert.deepEqual(words(), recordedWords());
  for (const method of ['flow', 'diffusion', 'regression'] as const) assert.ok(statSync(new URL(`../public/weights/${method}.rsw`, import.meta.url)).size < 700_000, method);
});

test('and so do the big tables and the puzzles', async () => { assert.deepEqual(await bigWords(), recordedBig()); });
