import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { frameOf, problemsWith } from '../core/body.ts';
import { gradeOf, passes } from '../core/exam.ts';
import { gaitOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { readLink } from '../core/link.ts';
import { Race } from '../core/race.ts';
import { fingerprint } from '../core/rng.ts';
import { SPEC, specText } from '../core/spec.ts';
import { wobble } from '../core/wobble.ts';
import { HOME, worldOf } from '../core/world.ts';
import { LESSONS } from '../room/lessons.ts';
import type { Showing } from '../gpu/scheduler.ts';
import { Recording } from '../room/recording.ts';
import { readSetting } from '../room/setting.ts';
import { CpuEngine } from '../twin/engine.ts';
import { champions, houseRacer } from '../zoo/champions.ts';
import { house } from '../zoo/house.ts';
import { championGait } from '../../../tools/swarm/gaits.ts';
import gaits from '../zoo/gaits.json' with { type: 'json' };
import { LAME, LESSON, lessonId, recordedOf, worldsOf, type StoredLesson } from '../zoo/lesson.ts';

const flat = groundOf({ kind: 'flat' }), { episode } = SPEC.world, stored = (id: string): StoredLesson => JSON.parse(readFileSync(new URL(`../zoo/lessons/${id}.json`, import.meta.url), 'utf8'));
/** The twin, answering at once. */
class Quick extends CpuEngine { override step(steps: number): void { super.step(steps); this.spent?.(0); } }
const settle = () => new Promise((go) => setImmediate(go));
/** Frames of the player, until `done`. */
async function watch(lesson: Recording, done: () => boolean): Promise<void> {
  for (let f = 1; !done(); f++) { assert.ok(f < 60_000, 'the lesson never got there'); lesson.frame((now += 1000 / 60)); if (lesson.showing?.at === lesson.showing?.long) await settle(); }
}
let now = 0;

test('there are eleven house creatures, each with a sound body, a champion that walks well and a lesson from this world', () => {
  const spec = fingerprint(specText());
  assert.equal(house.length, 11); assert.equal(new Set(house.map((b) => b.id)).size, 11);
  assert.deepEqual(Object.keys(champions).sort(), house.map(({ id }) => id).sort()); assert.deepEqual(Object.keys(LESSONS).sort(), house.flatMap(({ id }) => recordedOf(id).map((kind) => lessonId(id, kind))).sort());
  for (const body of house) {
    const { id } = body, champion = champions[id]!, lesson = stored(id), end = LESSON.generations - 1;
    assert.deepEqual(problemsWith(body), []); assert.ok(wobble(body).ok, id);
    assert.equal(champion.spec, spec, `${id} was trained in an older world. Run npm run zoo`); assert.equal(lesson.spec, spec, id);
    for (const list of [lesson.champion, lesson.lengths, lesson.upright, lesson.cost, lesson.price]) assert.equal(list.length, LESSON.generations); assert.equal(lesson.middles.length, LESSON.shows.length); assert.ok(lesson.reached && lesson.reached <= LESSON.generations, id);
    assert.deepEqual(lesson.worlds, worldsOf(body, 'home')); assert.ok(passes(gradeOf(frameOf(body), { upright: lesson.upright[end]!, lengths: lesson.lengths[end]! })), id); assert.ok(passes(champion.exam), `${id} is no good walker`);
    const read = readLink(champion.link); assert.ok(read.ok); assert.deepEqual(read.shared.limits, HOME);
    const racer = houseRacer(body), race = new Race([racer, racer], flat); race.step(episode);
    const lengths = (race.distances()[0]! * SPEC.floor.cell) / frameOf(body).length;
    assert.ok(Math.abs(lengths - champion.lengthsIn8Bits) < 0.02 && lengths > 5, `${id} went ${lengths}`);
  }
});

test('the dog, the camel and the giraffe walk, and the kangaroo hops, as such animals do', () => {
  const gait = (id: string) => { const body = house.find((b) => b.id === id)!, { kind, brain } = houseRacer(body); return gaitOf(frameOf(body), worldOf(flat), kind, brain); };
  // A walking dog has each foot down for 60 to 63% of a stride. The elephant bounds on its hind pair and its fore pair in turn, and the ostrich hops on both feet, which no real one does.
  for (const id of ['hound', 'dromedary', 'giraffe']) { const { air, duty, ended } = gait(id); assert.equal(ended, null); assert.ok(air < 0.02 && duty > 0.5 && duty < 0.75, `${id}: every foot off the ground ${air} of the time, and each foot down ${duty}`); }
  const { air, ended } = gait('kangaroo'); assert.equal(ended, null); assert.ok(air > 0.25, `${air}`);
});

test('the dog that goes lame has one lesson with two worlds in it', () => {
  const body = house.find((b) => b.id === LAME.id)!, lesson = stored(lessonId(body.id, 'lame')), end = LESSON.generations - 1; assert.equal(lesson.spec, fingerprint(specText()));
  assert.deepEqual(lesson.worlds, worldsOf(body, 'lame')); assert.deepEqual(lesson.shows, LAME.shows); assert.equal(lesson.middles.length, LAME.shows.length); assert.equal(lesson.champion.length, LAME.shows.at(-1));
  // It is the sound one's lesson until the foot goes, and it has a good walker by then.
  assert.ok(passes(gradeOf(frameOf(body), { upright: lesson.upright[end]!, lengths: lesson.lengths[end]! })));
  // One hind foot of the dog hangs loose, and no other muscle.
  const [whole, lame] = worldsOf(house[0]!, 'lame'), frame = frameOf(house[0]!); assert.equal(whole!.pull, undefined); assert.equal(lame!.from, LESSON.generations + 1);
  const foot = 10; assert.ok(frame.y[foot] === 0 && Math.min(...frame.x.filter((_, p) => frame.y[p] === 0)) === frame.x[foot]);
  assert.deepEqual(lame!.pull!.flatMap((s, m) => (s ? [] : [frame.muscle.indexOf(m)])), [...frame.a.keys()].filter((s) => frame.muscle[s]! >= 0 && (frame.a[s] === foot || frame.b[s] === foot)));
  // What the room says before anything has run is what the champions do.
  for (const [name, champion] of Object.entries(champions)) assert.deepEqual(gaits[name as 'stool'], championGait(champion.link), `${name}: run npm run zoo`);
});

test('a lesson with a change in it is played back in both of its worlds, to the bit', async () => {
  const lesson = new Recording(new Quick(), stored('hound_lame'), house[0]!, groundOf({ kind: 'steps' })); await lesson.start();
  for (const g of [LESSON.generations, LAME.from, LAME.from + 34]) { lesson.show(g); assert.equal(lesson.showing!.generation, g); assert.equal(lesson.worldAt(g).pull === null, g < LAME.from); lesson.proven = null; await watch(lesson, () => lesson.proven !== null); assert.deepEqual(lesson.proven, { generation: g, same: true }); }
  lesson.dispose();
});

test('every house creature passed the learning check', () => {
  const check = JSON.parse(readFileSync(new URL('../../../tools/swarm/results/learning-check.json', import.meta.url), 'utf8')) as { spec: string; bodies: { body: string; qualifies: boolean }[] };
  assert.equal(check.spec, fingerprint(specText())); for (const { id } of house) assert.equal(check.bodies.find((b) => b.body === id)?.qualifies, true, id);
});

test('a recorded lesson walks as it was recorded, to the bit, on every kind of floor', async () => {
  for (const [i, body] of house.entries()) {
    const floor = ([{ kind: 'flat' }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }, { kind: 'tilt', degrees: -7 }, { kind: 'tilt', degrees: 10 }] as const)[i % 6]!, lesson = new Recording(new Quick(), stored(body.id), body, groundOf(floor)), shown = 20;
    await lesson.start(); lesson.show(24); assert.equal(lesson.showing!.generation, shown);
    await watch(lesson, () => lesson.proven !== null);
    assert.deepEqual(lesson.proven, { generation: shown, same: true }, `${body.id} on ${floor.kind}`);
    lesson.dispose();
  }
});

test('the player goes through a lesson, and then its last generation walks again and again', async () => {
  const body = house.find((b) => b.id === 'stool')!, lesson = new Recording(new Quick(), stored(body.id), body, flat), seen: Showing[] = [];
  await lesson.start(); lesson.show(125); assert.equal(lesson.over, false);
  await watch(lesson, () => { if (seen.at(-1) !== lesson.showing) seen.push(lesson.showing!); return seen.length === 4; });
  assert.deepEqual(seen.map((s) => s.generation), [130, 170, 220, 220]); assert.ok(lesson.over && lesson.playing);
  lesson.show(1); assert.deepEqual(lesson.showing, { generation: 1, at: 0, long: episode });
  // A hidden page and a paused lesson stand still, and another floor starts the generation again.
  await watch(lesson, () => lesson.showing!.at > 100); const { at } = lesson.showing!;
  lesson.hide(true); for (let f = 0; f < 60; f++) lesson.frame((now += 16)); lesson.hide(false); lesson.pause(); for (let f = 0; f < 60; f++) lesson.frame((now += 16));
  assert.equal(lesson.showing!.at, at);
  lesson.setWorld({ ground: groundOf({ kind: 'ice' }) }); assert.deepEqual(lesson.showing, { generation: 1, at: 0, long: episode });
});

test('a setting file that is missing, damaged or from another version changes nothing', () => {
  const usual = readSetting(JSON.parse(readFileSync(new URL('../public/setting.json', import.meta.url), 'utf8')));
  assert.deepEqual(usual, { level: 'live', runs: 'live', hurdles: false, records: false, largest: { phone: 2048, laptop: 8192 } });
  for (const bad of [null, undefined, 'recorded', {}, { v: 2, level: 'recorded' }, { v: 1, level: 'off', largest_swarm: { phone: -4, laptop: 'many' } }, { v: 1, largest_swarm: null }]) assert.deepEqual(readSetting(bad), usual);
  assert.deepEqual(readSetting({ v: 1, level: 'recorded', largest_swarm: { phone: 256 } }), { level: 'recorded', runs: 'recorded', hurdles: false, records: false, largest: { phone: 256, laptop: 8192 } });
  assert.deepEqual(readSetting({ v: 1, board_runs: 'recorded' }), { ...usual, runs: 'recorded' });
  assert.deepEqual(readSetting({ v: 1, hurdles: 'on', records: 'on' }), { ...usual, hurdles: true, records: true });
});
