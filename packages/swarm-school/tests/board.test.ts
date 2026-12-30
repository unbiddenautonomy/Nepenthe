import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COURSE_GROUPS, courseGroup, examinesOf, type CourseRecord } from '../board/course.ts';
import { BOARD, groupId, GROUPS, SEEDS, type BoardRecord } from '../board/plan.ts';
import type { Middle, Results } from '../board/results.ts';
import { num, owned, ranking, rowsOf, said, type Choice, type Ran } from '../board/rows.ts';
import { estimate, interquartileMean, profile, TIMES } from '../board/stats.ts';
import { frameOf, problemsWith } from '../core/body.ts';
import { groundOf } from '../core/ground.ts';
import { HURDLES } from '../core/hurdles.ts';
import { MAIN } from '../core/engine.ts';
import { Race } from '../core/race.ts';
import { fingerprint } from '../core/rng.ts';
import { train } from '../core/run.ts';
import { SPEC, specText } from '../core/spec.ts';
import { HOME, worldOf } from '../core/world.ts';
import { wobble } from '../core/wobble.ts';
import { racersOf, type Exploit } from '../exploits/types.ts';
import { TWIN_BUDGET } from '../gpu/budget.ts';
import { tryRun } from '../room/trial.ts';
import { CpuEngine } from '../twin/engine.ts';
import { compiled } from '../scripts/lanes.ts';
import { crosser, examiner } from '../twin/examiner.ts';
import { house } from '../zoo/house.ts';
import { recorded } from './recorded.ts';

const theirs = JSON.parse(readFileSync(new URL('./fixtures/rliable.json', import.meta.url), 'utf8')) as { scores: number[][]; all: { mean: number; low: number; high: number }; one: { mean: number; low: number; high: number }; marks: number[]; profile: number[] };

test('the statistics match the library that the method\'s authors wrote', () => {
  for (const [rows, them] of [[theirs.scores, theirs.all], [theirs.scores.slice(5), theirs.one]] as const) {
    const ours = estimate(rows, TIMES.headline);
    assert.ok(Math.abs(ours.mean - them.mean) < 1e-12, 'the mean itself has no luck in it');
    // The two ends come from other random draws than theirs, so they agree to within the luck of 50,000 draws.
    const width = them.high - them.low;
    for (const end of ['low', 'high'] as const) assert.ok(Math.abs(ours[end] - them[end]) < 0.015 * width, `${end}: ${ours[end]} and ${them[end]}`);
  }
  profile(theirs.scores, theirs.marks).forEach((share, i) => assert.ok(Math.abs(share - theirs.profile[i]!) < 1e-12));
});

test('a run that never got there counts as a failure and is never dropped', () => {
  const some = [9, 10, 11, 12, 13, 14, 15, 16], never = Infinity;
  assert.equal(interquartileMean([1, 2, 3, 4, 5, 6, 7, 8]), 4.5); assert.equal(interquartileMean([...some, never, never]), 13.5);
  const few = estimate([[...some, never, never]], 2000), many = estimate([[...some.slice(4), never, never, never, never]], 2000);
  assert.ok(Number.isFinite(few.mean) && few.high === never, 'two failures in ten leave the mean, and an interval without an end'); assert.equal(many.mean, never);
  assert.deepEqual(estimate(theirs.scores, 500), estimate(theirs.scores, 500));
});

test('the plan holds twenty fresh seeds for every line, and no line twice', () => {
  assert.equal(new Set(GROUPS.map((g) => g.id)).size, GROUPS.length); assert.equal(SEEDS.length, 20); assert.equal(new Set(SEEDS).size, 20);
  assert.ok(SEEDS.every((s) => s > 1000), 'seeds that no setting was chosen on');
  for (const g of GROUPS) { assert.equal(g.n % 2, 0); assert.ok(g.generations > 0 && (g.floors ? g.brain === 'network' && g.method === MAIN : true)); }
  // The rivals and the other brains spend exactly what the room's own learner spends.
  assert.equal(new Set(GROUPS.filter((g) => !g.untilPassed).map((g) => g.n * g.generations)).size, 1);
  assert.ok(BOARD.floors.every((f) => f.kind !== 'tilt' || Math.abs(f.degrees) <= SPEC.floor.steepest));
});

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;
const results = read<Results>('../board/results.json'), rows = rowsOf(results), m = (mean: number | null, low = mean, high = mean): Middle => ({ mean, low, high });

test('a verdict follows from the intervals alone', () => {
  assert.equal(ranking([{ name: 'the cat', middle: m(3, 2.5, 3.5) }, { name: 'the dog', middle: m(5, 4, 6) }, { name: 'the hen', middle: m(1, 0.5, 1.5) }]), 'The dog went 5.0 body lengths, the cat 3.0 and the hen 1.0. No two of the intervals overlap.');
  assert.equal(ranking([{ name: 'the cat', middle: m(4.5, 3.9, 5) }, { name: 'the dog', middle: m(5, 4, 6) }, { name: 'the hen', middle: m(1, 0.5, 1.5) }]), 'The dog went 5.0 body lengths, the cat 4.5 and the hen 1.0. The dog and the cat are too close to call by distance, because the intervals overlap.');
  // The room admits it when its own method is beaten, and only then.
  const of = (ars: Middle, es: Middle) => owned({ rivals: { es: { all: es }, ars: { all: ars } } });
  assert.match(of(m(5, 4.8, 5.2), m(6, 5.8, 6.2)), /its own method is not the best one here/); assert.equal(of(m(5, 4.8, 5.9), m(6, 5.8, 6.2)), ''); assert.equal(of(m(7, 6.8, 7.2), m(6, 5.8, 6.2)), '');
  assert.equal(said(m(49.04, 40, null), 0), '49 (40 to never)'); assert.equal(said(m(null)), 'never'); assert.equal(num(-0.04), '0.0'); assert.equal(num(-1.25, 2), '−1.25');
});

test('the page\'s numbers come from the records that are stored beside it, all of this world', recorded, () => {
  const folder = new URL('../board/records/', import.meta.url), all = <T>(at: URL) => readdirSync(at).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(new URL(f, at), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as T)), records = all<BoardRecord>(folder), sent = all<CourseRecord>(new URL('../board/course/', import.meta.url));
  assert.equal(results.spec, fingerprint(specText()), 'the world has changed. Record the Board again');
  assert.equal(records.length, GROUPS.length * SEEDS.length); assert.ok(records.every((r) => r.spec === results.spec)); assert.equal(new Set(records.map((r) => `${r.group} ${r.seed}`)).size, records.length);
  assert.equal(results.from, fingerprint([...records, ...sent].map((r) => r.hash).join(' ')), 'run npm run board-results');
  for (const { id } of house) assert.deepEqual(results.learning[id]!.reached, SEEDS.map((s) => records.find((r) => r.group === groupId(id) && r.seed === s)!.reached));
});

test('every row has twenty runs on every line, for every creature, and says so in whole sentences', () => {
  assert.equal(rows.length, 8);
  const sound = (text: string) => { assert.doesNotMatch(text, /undefined|NaN|Infinity|null/, text); assert.match(text, /\.$/, text); };
  for (const row of rows) for (const { id } of house) {
    sound(row.says); sound(row.note);
    for (const line of row.strips(id).lines) assert.equal(line.values.length, SEEDS.length, `${row.id}: ${line.name}`);
    for (const choice of row.choices(id)) {
      for (const { band, name } of row.curve?.(id, choice).lines ?? []) { assert.ok(band.mean.length > 20, name); band.mean.forEach((v, i) => assert.ok(band.low[i]! <= v && v <= band.high[i]!, `${row.id}: ${name}`)); }
      const line = choice.sees ? COURSE_GROUPS.find((g) => g.id === courseGroup(choice.body)) : GROUPS.find((g) => g.id === groupId(choice.body, choice.method, choice.brain, choice.n)); assert.ok(line, 'a run here is a line of the plan'); if (!recorded.skip) assert.equal(choice.generations, line.generations); assert.equal(choice.untilPassed || !line.untilPassed, true);
      for (const reached of [7, null]) {
        const ran: Ran = { engine: 'gpu', seed: 1001, seconds: 12, untilPassed: 5, champion: [1, 2], median: [0, 1], lengths: [2, 30], reached, last: { upright: 60, lengths: 30, pace: 0.7 }, eight: { upright: 59, lengths: 29, pace: 0.68 }, after: [1, 4], ...(choice.sees ? { course: { climbs: [0.05, 0.22], ducks: [1.1, reached ? 0.77 : 1.05], shut: [0.1, 0.9] as [number, number] } } : {}) }, mine = row.mine(ran, choice); sound(mine.says);
        assert.ok(mine.dots.length && mine.dots.every((d) => d.line >= 0 && d.line < row.strips(id).lines.length));
      }
    }
  }
});

test('a run made on the page is the run that the recorder makes, to the bit', async () => {
  let now = 0; const page = globalThis as { requestAnimationFrame?: unknown }; page.requestAnimationFrame = (go: (now: number) => void) => setImmediate(() => go((now += 16)));
  class Quick extends CpuEngine { override step(steps: number): void { super.step(steps); this.spent?.(0.01); } override perturb(g: number): void { super.perturb(g); this.spent?.(0.01); } override update(w: Float32Array): void { super.update(w); this.spent?.(0.01); } }
  const lanes = compiled().module, open = async () => ({ learner: new Quick({ lanes, brief: true }), replay: new Quick({ lanes }), lost: new Promise<void>(() => {}), stepsASecond: 1e8, budget: TWIN_BUDGET }), body = house.find((b) => b.id === 'tent')!, flat = groundOf({ kind: 'flat' }), short = (n: number) => Number(n.toFixed(3));
  const seen: number[] = [], one = (over: Partial<Choice> = {}): Choice => ({ name: '', body: 'tent', method: MAIN, brain: 'network', n: 32, generations: 6, untilPassed: false, ...over }), stop = new AbortController();
  for (const choice of [one({ floor: { kind: 'steps' } }), one({ method: 'random' }), one({ method: 'es' }), one({ brain: 'one-layer' }), one({ sees: true, generations: HURDLES.lesson.walks + 6 }), one({ n: 128, generations: 40, untilPassed: true })]) {
    const sees = choice.sees ?? false, limits = HOME, frame = frameOf(body, [], sees), examine = examiner(frame, choice.brain, lanes), course = sees ? crosser(frame, choice.brain, lanes) : null, setup = { body, ground: flat, limits, method: choice.method, brain: choice.brain, n: choice.n, seed: 1001, sees }, theirs = await train(new CpuEngine({ lanes, brief: true }), setup, { generations: choice.generations, examine, untilPassed: choice.untilPassed, ...(course ? { tries: course.tries, examines: examinesOf(choice.generations) } : {}) });
    const ours = await tryRun({ open, judge: { examine: async (brain, world, blind) => (course ? course.exam(brain, world, blind) : examine(brain, world)), tries: async (...of) => course!.tries(...of) }, body, choice, seed: 1001, stop: stop.signal, each: ({ done }) => seen.push(done) }), marks = theirs.generations.flatMap((g) => g.exam ?? []); assert.equal(marks.length, sees ? Array.from({ length: choice.generations }, (_, i) => i + 1).filter(examinesOf(choice.generations)).length : theirs.generations.length);
    assert.deepEqual(ours.champion, theirs.generations.map((g) => short(g.champion))); assert.deepEqual(ours.median, theirs.generations.map((g) => short(g.median))); assert.deepEqual(ours.lengths, marks.map((e) => short(e.lengths)));
    assert.equal(ours.reached, theirs.reached); assert.equal(ours.last.upright, marks.at(-1)!.upright); if (choice.untilPassed) assert.ok(ours.reached! > 1 && ours.reached! < 40);
    if (sees) { const { climbs, ducks } = course!.exam(theirs.middle, worldOf(flat, limits, null, theirs.generations.at(-1)!.level), true).past!; assert.deepEqual(ours.course, { climbs: marks.map((e) => short(e.past!.climbs)), ducks: marks.map((e) => short(e.past!.ducks)), shut: [short(climbs), short(ducks)] }); assert.ok(theirs.generations.at(-1)!.level); } else assert.equal(ours.course, undefined);
    if (!choice.floor) { assert.equal(ours.after.length, 0); continue; }
    const on = await train(new CpuEngine({ lanes, brief: true }), { ...setup, ground: groundOf(choice.floor) }, { generations: choice.generations + BOARD.relearn, examine, from: { generation: choice.generations, middle: theirs.middle } });
    assert.deepEqual(ours.after.slice(1), on.generations.map((g) => short(g.exam!.lengths))); assert.equal(ours.after.length, BOARD.relearn + 1);
  }
  assert.ok(Math.max(...seen) >= 6 + BOARD.relearn);
  stop.abort(new Error('stopped by the visitor')); await assert.rejects(tryRun({ open, judge: { examine: async () => ({ upright: 0, lengths: 0, pace: 0 }), tries: async () => ({ hurdle: [0, 0], bar: [0, 0] }) }, body, choice: one(), seed: 1001, stop: stop.signal, each: () => {} }), /stopped by the visitor/); delete page.requestAnimationFrame;
});

test('the one that was paid for balance is level and goes a third as far as its twin that was not', recorded, () => {
  const exploit = read<Exploit>('../exploits/waiter.json'), { body, middle, then, paid } = exploit, race = new Race(racersOf(exploit), groundOf({ kind: 'flat' }), SPEC.world.episode); race.step(SPEC.world.episode);
  assert.deepEqual(race.distances().map((d) => Number(((d * SPEC.floor.cell) / frameOf(body).length).toFixed(2))), [then, paid!.rival.lengths]); assert.notEqual(middle, paid!.rival.middle); assert.ok(paid!.level > 0.95 && paid!.level > paid!.rival.level);
  const [both, alone] = paid!.pairs; assert.equal(both[0], then); assert.equal(both.length, 5); assert.ok(both.every((far, i) => far < 0.4 * alone[i]!));
});

test('every exploit still cheats under its own rules, and the room has mended or refuses it', recorded, () => {
  for (const id of ['buzz', 'hover', 'speck']) {
    const exploit = read<Exploit>(`../exploits/${id}.json`), { body, allowed, then, now } = exploit, race = new Race(racersOf(exploit), groundOf({ kind: 'flat' }), SPEC.world.episode); race.step(SPEC.world.episode);
    const lengths = race.distances().map((d) => Number(((d * SPEC.floor.cell) / frameOf(body, allowed).length).toFixed(2)));
    assert.deepEqual(lengths, now === null ? [then] : [then, now], id); assert.ok(then > SPEC.walk, id);
    assert.ok(now === null ? problemsWith(body).length > 0 || !wobble(body).ok : now < SPEC.walk, id);
  }
});
