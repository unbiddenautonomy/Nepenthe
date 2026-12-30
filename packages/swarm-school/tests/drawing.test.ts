import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, problemsWith, type Body } from '../core/body.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import { addPoint, BLANK, cycleJoin, hitAt, movePoint, removePoint, removeSpring, toggleMuscle, type Draft } from '../core/draft.ts';
import { groundOf, type Floor } from '../core/ground.ts';
import { readLink, writeLink } from '../core/link.ts';
import { Race, RACE_STEPS } from '../core/race.ts';
import { fingerprint, stream } from '../core/rng.ts';
import { standsFor, WOBBLE, wobble } from '../core/wobble.ts';
import { HOME } from '../core/world.ts';
import { randomAnimal, randomBody } from '../scripts/random-body.ts';
import { house } from '../zoo/house.ts';
import { champion, dog } from './walking-dog.ts';

const drawn = (...at: [number, number][]) => at.reduce((d, [x, y]) => addPoint(d, x, y), BLANK as Draft);
const square = drawn([2, 2], [2, 7], [7, 7], [7, 2]);

test('four taps draw a body that can learn, because each point joins its nearest neighbours', () => {
  assert.equal(square.points.length, 4); assert.equal(square.springs.length, 6); assert.ok(square.springs.every((s) => s[2] === 1));
  assert.deepEqual(problemsWith(square), []);
  assert.equal(addPoint(square, 7, 2), square, 'a taken square'); assert.equal(addPoint(square, 16, 2), square, 'off the grid');
});

test('a draft can be changed in every way that the sheet offers, and the one before it stays as it was', () => {
  const before = JSON.stringify(square);
  assert.deepEqual(movePoint(square, 3, 9, 1).points[3], [9, 1]); assert.equal(movePoint(square, 3, 2, 2), square);
  const three = removePoint(square, 1);
  assert.equal(three.points.length, 3); assert.equal(three.springs.length, 3); assert.ok(three.springs.every(([a, b]) => a < 3 && b < 3 && a !== b)); assert.deepEqual(problemsWith(three), []);
  assert.equal(toggleMuscle(square, 0).springs[0]![2], 0); assert.equal(removeSpring(square, 0).springs.length, 5);
  // Joined by a muscle, by a plain spring, not joined, and round again.
  const plain = cycleJoin(square, 1, 0), none = cycleJoin(plain, 0, 1), again = cycleJoin(none, 1, 0);
  assert.deepEqual([plain, none, again].map((d) => d.springs.find(([a, b]) => a + b === 1)?.[2]), [0, undefined, 1]);
  assert.equal(JSON.stringify(square), before);
});

test('no run of taps, drags and removals breaks a rule that the sheet cannot name', () => {
  const next = stream(5), below = (n: number) => Math.floor(next() * n), allowed = new Set(['points', 'no-muscle', 'in-pieces', 'small']);
  for (let run = 0; run < 60; run++) {
    let d: Draft = BLANK;
    for (let i = 0; i < 80; i++) {
      const p = below(Math.max(1, d.points.length)), q = below(Math.max(1, d.points.length)), what = next();
      if (!d.points.length || what < 0.4) d = addPoint(d, below(16), below(16));
      else if (what < 0.55) d = movePoint(d, p, below(16), below(16)); else if (what < 0.85) d = cycleJoin(d, p, q);
      else if (what < 0.92) d = removePoint(d, p); else if (d.springs.length) d = toggleMuscle(d, below(d.springs.length));
      for (const problem of problemsWith(d)) assert.ok(allowed.has(problem), problem);
    }
  }
});

test('a finger finds the point it is near, then the spring, then the square', () => {
  assert.deepEqual(hitAt(square, 2.6, 2.5, 0.9), { on: 'point', point: 0 });
  assert.equal(hitAt(square, 2.3, 4.6, 0.9).on, 'spring');
  assert.deepEqual(hitAt(square, 10.4, 11.6, 0.9), { on: 'cell', x: 10, y: 12 });
  assert.deepEqual(hitAt(BLANK, -3, 40, 0.9), { on: 'cell', x: 0, y: 15 });
});

test('the wobble test passes the dog and always says the same, and it stops a body that shakes itself apart', () => {
  const calm = wobble(dog);
  assert.ok(calm.ok && calm.clamped < WOBBLE.clamped / 5); assert.deepEqual(wobble(dog), calm);
  // One of the few random bodies that fail: a chain that is stretched out by its own weight.
  const long = wobble(randomBody(36)); assert.ok(!long.ok && long.grown > WOBBLE.grown, JSON.stringify(long)); assert.ok(long.busiest >= 0 && long.busiest < 16);
  // No point is so light for its springs that it lives at the speed limit.
  for (let i = 0; i < 60; i++) assert.ok(wobble(randomBody(i)).clamped < WOBBLE.clamped, `random-${i}`);
});

test('a link carries the same creature and the same race, on the floor it was run on', () => {
  const heavy = { ...dog, mass: dog.points.map((_, p) => 40 + p) }, brain = packBrain(Float32Array.from(champion, (n, i) => n * (i % 7 ? 1 : 0.8)), frameOf(dog)), floor: Floor = { kind: 'tilt', degrees: -4 };
  const race = (body: Body, small: typeof brain, on: Floor) => { const r = new Race([{ body, kind: 'network', brain: unpackBrain(small) }, { body: dog, kind: 'network', brain: champion }], groundOf(on)); while (!r.over) r.step(5); return r; };
  const sent = race(heavy, brain, floor), read = readLink(writeLink({ floor, points: dog.points, springs: dog.springs, mass: heavy.mass, brain: { kind: 'network', ...brain } }));
  assert.ok(read.ok && read.shared.brain);
  const { points, springs, mass, brain: arrived } = read.shared, opened = race({ v: 1, id: 'shared', name: 'Shared', points, springs, mass: mass! }, arrived, read.shared.floor);
  assert.equal(sent.at, RACE_STEPS); assert.deepEqual(opened.distances(), sent.distances());
  assert.deepEqual(opened.lanes.map((l) => fingerprint(l.state)), sent.lanes.map((l) => fingerprint(l.state)));
});

test('a drawing is told whether it stands by itself, and a random animal can always be drawn', () => {
  // A leg with a knee and an ankle folds unless a muscle holds it, and the giraffe and the person go down in under a second.
  for (const body of house) { const long = standsFor(body); assert.ok(['giraffe', 'person'].includes(body.id) ? long < 1 : long === 8, `${body.id}: ${long} s`); }
  // Two stilts under one end of a long back.
  const tips: Body = { v: 1, id: 'tips', name: 'Tips', points: [[0, 0], [1, 0], [0, 4], [9, 4], [5, 6]], springs: [[0, 2, 1], [1, 2, 1], [0, 1, 1], [2, 3, 1], [2, 4, 1], [3, 4, 1]] }, falls = standsFor(tips);
  assert.deepEqual(problemsWith(tips), []); assert.ok(falls > 0.1 && falls < 2, `${falls} s`); assert.equal(standsFor(tips), falls); assert.equal(standsFor(tips, { ...HOME, fragility: 0 }), 8);
  let stand = 0; for (let seed = 1; seed <= 60; seed++) { const body = randomAnimal(seed); assert.deepEqual(problemsWith(body), []); stand += Number(standsFor(body) === 8); }
  assert.ok(stand > 20 && stand < 50, `${stand} of 60 stand`);
});
