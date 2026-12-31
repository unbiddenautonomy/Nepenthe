import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { frameOf, problemsWith } from '../core/body.ts';
import { unpackBrain } from '../core/brain.ts';
import { worldIn } from '../core/engine.ts';
import { passes } from '../core/exam.ts';
import { readLink } from '../core/link.ts';
import { fingerprint, stream } from '../core/rng.ts';
import { train } from '../core/run.ts';
import { wobble } from '../core/wobble.ts';
import { compiled } from '../scripts/lanes.ts';
import { randomBody } from '../scripts/random-body.ts';
import { CpuEngine } from '../twin/engine.ts';
import { examiner } from '../twin/examiner.ts';
import { raise } from '../twin/raise.ts';
import { BREED, Breeding, breedText, goodAgain, KINDS, kindOf, lessonFor, seedAgain, seedOf, takesPart, walks, worthOf, type BreedRecord, type Grade, type Shape, type StoredWall } from '../zoo/breed.ts';
import { HOME } from '../core/world.ts';
import { house } from '../zoo/house.ts';
import { recorded } from './recorded.ts';
import { added, middleRun } from '../../../tools/swarm/breed.ts';

const { module: lanes } = compiled(), stool = house.find((b) => b.id === 'stool')!;
/** A mark that follows from the body alone, so that a run needs no lessons. */
const marked = ({ points, springs }: Shape): Grade => { const next = stream(parseInt(fingerprint(JSON.stringify([points, springs])), 16)); return { upright: Math.floor(next() * 65), lengths: next() * 60 }; };
/** A run whose lessons end in an order of its own, on so many threads. */
function runOn(threads: number, bodies: number, order: () => number, run = new Breeding(7)): Breeding {
  const going: number[] = [], until = run.made.length + bodies;
  while (run.told < until) {
    while (going.length < threads && run.made.length < until) { const child = run.next(); if (!child) break; going.push(child.at); }
    const [at] = going.splice(Math.floor(order() * going.length), 1); run.tell(at!, marked(run.made[at!]!));
  }
  return run;
}

test('the same seed gives the same bodies and the same wall, on any number of threads and in any order', () => {
  const one = runOn(1, 600, () => 0);
  for (const threads of [3, 8, 40]) { const other = runOn(threads, 600, stream(threads)); assert.deepEqual(other.made, one.made); assert.deepEqual(new Map([...other.places].sort()), new Map([...one.places].sort())); }
  assert.notDeepEqual(runOn(1, 1, () => 0, new Breeding(8)).made[0], one.made[0]);
});

test('every body can be drawn in the room, has a place, and comes from an older one', () => {
  const { made } = runOn(4, 1500, stream(1));
  for (const child of made) {
    assert.deepEqual(problemsWith(child), []); assert.ok(takesPart(child) && kindOf(child) === child.kind && KINDS.includes(child.kind));
    if (child.at < BREED.tangles) assert.equal(child.parent, null); else assert.ok(child.parent! < child.at - BREED.behind, 'its parent had come to something'); 
    if (child.parent !== null) assert.notDeepEqual([child.points, child.springs], [made[child.parent]!.points, made[child.parent]!.springs]);
  }
  assert.equal(new Set(made.map((c) => c.kind)).size, KINDS.length, 'all sixteen kinds come up');
});

test('a kind is a shape and a number of feet', () => {
  const box = (wide: number, tall: number, feet: number): Shape => ({ points: [...Array.from({ length: feet }, (_, i) => [i, 0] as const), [0, tall], [wide, tall]], springs: [] });
  assert.deepEqual([box(10, 4, 2), box(10, 5, 3), box(10, 8, 4), box(10, 13, 5), box(10, 13, 7), box(10, 13, 1)].map(kindOf), ['low 2', 'long 3', 'square 4', 'tall 5', 'tall 5', null]); assert.equal(KINDS.length, 16);
});

test('a place goes to a good walker first, then to speed for size, and a lucky one can be taken off', () => {
  const run = runOn(4, 800, stream(2)), best = (kind: string, not = -1) => run.made.filter((c) => c.kind === kind && c.at !== not).sort((a, b) => { const [p, q] = [run.grades[a.at]!, run.grades[b.at]!]; return Number(walks(b, q)) - Number(walks(a, p)) || worthOf(b, q) - worthOf(a, p) || a.at - b.at; })[0]!.at;
  for (const [kind, at] of run.places) assert.equal(at, best(kind));
  const [kind, lucky] = [...run.places][0]!; run.strike(lucky); assert.equal(run.places.get(kind), best(kind, lucky));
  // Twice the body goes as far in half as many lengths of its own, and is faster for its size.
  const small: Shape = { points: [[0, 0], [8, 0]], springs: [] }, large: Shape = { points: [[0, 0], [16, 0]], springs: [] }; assert.ok(worthOf(large, { upright: 64, lengths: 20 }) > worthOf(small, { upright: 64, lengths: 20 }) && worthOf(large, { upright: 64, lengths: 20 }) < worthOf(small, { upright: 64, lengths: 40 }));
});

test('a stored run goes on just as it would have', () => {
  const whole = runOn(3, 700, stream(3)), half = runOn(3, 400, stream(4)), grades = half.grades as Grade[], on = runOn(5, 300, stream(5), Breeding.from({ seed: 7, upright: grades.map((g) => g.upright), lengths: grades.map((g) => g.lengths), struck: [] }));
  assert.deepEqual(on.made, whole.made); assert.deepEqual(new Map([...on.places].sort()), new Map([...whole.places].sort()));
  const line = whole.lineOf([...whole.places.values()].find((at) => whole.made[at]!.parent !== null)!); assert.equal(line[0]!.parent, null); line.slice(1).forEach((child, i) => assert.equal(child.parent, line[i]!.at));
});

test('a body is taught as every other creature is, and one that shakes itself apart scores nothing', async () => {
  const setup = { ...lessonFor(stool, 11), n: 64 }, { exam, brain } = await raise(setup, 6, lanes), { middle } = await train(new CpuEngine({ lanes }), setup, { generations: 6 });
  assert.deepEqual(brain, middle); assert.deepEqual(exam, examiner(frameOf(stool), 'network', lanes)(middle, worldIn(setup))); assert.deepEqual(await raise(setup, 6, null), { exam, brain }, 'and the plain twin agrees');
  const wild = randomBody(817); assert.ok(!wobble(wild, setup.limits).ok); assert.deepEqual(await raise({ ...setup, body: wild }, 6, lanes), { exam: { upright: 0, lengths: 0, pace: 0 }, brain: null });
});

const at = (file: string) => new URL(`../${file}`, import.meta.url), read = <T>(file: string) => JSON.parse(readFileSync(at(file), 'utf8')) as T;
test('three recorded runs stand behind the wall, and every body on it learned to walk again', recorded, async () => {
  const wall = read<StoredWall>('zoo/wall.json'), runs = [1, 2, 3].map((seed) => read<BreedRecord>(`board/breeds/run-${seed}.json`)), spec = fingerprint(breedText());
  for (const { seed, upright, lengths, struck, again, ...rest } of runs) {
    assert.equal(rest.spec, spec, 'the rules have changed. Run npm run breed'); assert.equal(upright.length, 2000); assert.equal(rest.hash, fingerprint(JSON.stringify([{ seed, upright, lengths, struck }, again])));
    const run = Breeding.from({ seed, upright, lengths, struck }); for (const place of run.places.values()) if (walks(run.made[place]!, run.grades[place]!)) assert.ok(goodAgain(run.made[place]!, again.find((a) => a.at === place)!) >= BREED.again.good);
    for (const lucky of struck) assert.ok(goodAgain(run.made[lucky]!, again.find((a) => a.at === lucky)!) < BREED.again.good); assert.ok(run.walking >= 14, `run ${seed} has ${run.walking} good walkers`);
  }
  for (const { seed } of runs) {
    const { spec: by, again, hash, tangles, upright, lengths, struck } = read<BreedRecord>(`board/breeds/random-${seed}.json`); assert.equal(by, spec); assert.deepEqual([tangles, upright.length], [2000, 2000]); assert.equal(hash, fingerprint(JSON.stringify([{ seed, tangles, upright, lengths, struck }, again])));
    const run = Breeding.from({ seed, upright, lengths, struck, tangles: 2000 }); assert.ok(run.made.every((body) => body.parent === null)); assert.deepEqual(run.made.slice(0, BREED.tangles), Breeding.from(runs.find((r) => r.seed === seed)!).made.slice(0, BREED.tangles), 'both runs of a pair start with the same bodies');
  }
  assert.deepEqual(wall.against, added()); assert.equal(wall.seed, middleRun(), 'the wall is the middle one of the three runs'); assert.equal(Breeding.from(wall).walking, wall.places.length, 'and each body on it walks well');
  const of = runs.find((r) => r.seed === wall.seed)!, run = Breeding.from(wall); assert.equal(wall.spec, spec); assert.deepEqual([wall.upright, wall.lengths, wall.struck], [of.upright, of.lengths, of.struck]); assert.deepEqual(wall.places.map((p) => p.at), [...run.places.values()].sort((a, b) => a - b));
  const limits = HOME;
  for (const { at: place, link } of wall.places) {
    const shared = readLink(link); assert.ok(shared.ok); const { points, springs } = run.made[place]!; assert.deepEqual([shared.shared.points, shared.shared.springs, shared.shared.limits], [points, springs, limits]);
    const setup = lessonFor(run.made[place]!, 1), exam = examiner(frameOf(setup.body), 'network', lanes)(unpackBrain(shared.shared.brain!), worldIn(setup)); assert.ok(passes(exam), `body ${place} walks with a brain of 8 bits as well: ${JSON.stringify(exam)}`);
  }
  // One lesson of the run and one of the second look come out as they were recorded.
  const { at: first } = wall.places[0]!, once = await raise(lessonFor(run.made[first]!, seedOf(wall.seed, first)), BREED.lesson.generations, lanes), look = of.again.find((a) => a.at === first)!, twice = await raise(lessonFor(run.made[first]!, seedAgain(wall.seed, first, 0)), BREED.lesson.generations, lanes);
  assert.deepEqual([once.exam.upright, Math.round(1000 * once.exam.lengths) / 1000], [wall.upright[first], wall.lengths[first]]); assert.deepEqual([twice.exam.upright, Math.round(1000 * twice.exam.lengths) / 1000], [look.upright[0], look.lengths[0]]);
});
