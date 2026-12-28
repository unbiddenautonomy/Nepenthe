import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize, sensesOf } from '../core/brain.ts';
import type { Setup, Swarm, Work } from '../core/engine.ts';
import { FOOD } from '../core/food.ts';
import { groundOf } from '../core/ground.ts';
import { train } from '../core/run.ts';
import { SPEC } from '../core/spec.ts';
import { FREE } from '../core/world.ts';
import { BUDGET } from '../gpu/budget.ts';
import { Lesson, Planner, type Pair } from '../gpu/scheduler.ts';
import { compiled } from '../scripts/lanes.ts';
import { CpuEngine } from '../twin/engine.ts';

const body: Body = { v: 1, id: 't', name: 'T', points: [[0, 0], [6, 0], [3, 5]], springs: [[0, 1, 1], [1, 2, 1], [0, 2, 1]] };
const N = 16, setup = (over: Partial<Setup> = {}): Setup => ({ body, ground: groundOf({ kind: 'flat' }), brain: 'one-layer', method: 'es', n: N, seed: 3, ...over });
const { module: lanes } = compiled(), settle = () => new Promise((go) => setImmediate(go));

/** The twin's real sums with a stopwatch that says whatever a test wants. Answers arrive one frame late, as a GPU's do. */
class Bench {
  /** Milliseconds a creature-step, and what making or moving one brain costs. */
  step: number; brain: number;
  sent: { work: Work; steps: number; ms: number }[] = []; #late: (() => void)[] = []; #lose!: () => void;
  constructor(step: number, brain = 20 * step) { this.step = step; this.brain = brain; }
  swarm(): Swarm { return new Timed(this); }
  /** A piece of work was sent. Its time is told a frame later. */
  note(work: Work, steps: number, ms: number, spent: ((ms: number) => void) | null): void { this.sent.push({ work, steps, ms }); if (spent) this.#late.push(() => spent(ms)); }
  pair(): Pair { return { learner: this.swarm(), replay: this.swarm(), lost: new Promise<void>((go) => { this.#lose = go; }), stepsASecond: 1000 / this.step }; }
  lose(): void { this.#lose(); }
  /** One frame: last frame's answers come in, then new work goes out. Returns what was sent. */
  async frame(lesson: Lesson, now: number) {
    for (const answer of this.#late.splice(0)) answer();
    this.sent = []; lesson.frame(now); await settle();
    return this.sent;
  }
}
class Timed extends CpuEngine {
  #bench: Bench; #n = N;
  constructor(bench: Bench) { super({ lanes }); this.#bench = bench; }
  override setup(s: Setup): Promise<void> { this.#n = s.n; return super.setup(s); }
  override step(steps: number): void { super.step(steps); this.#bench.note('step', steps, steps * this.#n * this.#bench.step, this.spent); }
  override perturb(generation: number): void { super.perturb(generation); this.#bench.note('perturb', 1, this.#n * this.#bench.brain, this.spent); }
  override update(weights: Float32Array): void { super.update(weights); this.#bench.note('update', 1, this.#n * this.#bench.brain, this.spent); }
}
const ms = (sent: readonly { ms: number }[]) => sent.reduce((sum, s) => sum + s.ms, 0);

test('a frame never sends more than its budget, on devices of every speed', async () => {
  // Creature-steps a second for a swarm of 2,048, folded into the 16 that this test really runs.
  for (const speed of [2e6, 2e7, 2e8]) {
    const cost = (1000 / speed) * (2048 / N), bench = new Bench(cost), lesson = new Lesson(async () => bench.pair(), setup());
    await lesson.start();
    let whole = 0, most = 0, frames = 700;
    for (let f = 1; f <= frames; f++) {
      const sent = await bench.frame(lesson, f * (1000 / 60)), long = sent.some((s) => s.ms > BUDGET.slice + 1e-6 && (s.work !== 'step' || s.steps === SPEC.world.tick));
      whole += ms(sent); if (!long) most = Math.max(most, ms(sent));
      assert.ok(sent.every((s) => s.work !== 'step' || s.ms <= BUDGET.most), 'a slice was planned past the most');
    }
    assert.equal(lesson.trouble, null);
    assert.ok(most <= BUDGET.frame + 1e-6, `at ${speed} a frame took ${most.toFixed(2)} ms`);
    assert.ok(whole / frames <= BUDGET.frame + 1e-6 && whole / frames > BUDGET.frame * 0.5, `at ${speed} the mean frame took ${(whole / frames).toFixed(2)} ms`);
    assert.ok(lesson.generation > 1, `at ${speed} the learner stood still`);
  }
});

test('a device that turns slow is believed at once, and one that is fast again bit by bit', async () => {
  const cost = 1e-3, bench = new Bench(cost), lesson = new Lesson(async () => bench.pair(), setup());
  await lesson.start();
  let now = 0;
  const run = async (frames: number) => { let most = 0; for (let f = 0; f < frames; f++) most = Math.max(most, ms(await bench.frame(lesson, (now += 1000 / 60)))); return most; };
  await run(60); bench.step = 3 * cost; bench.brain = 60 * cost;
  await run(4);
  assert.ok((await run(200)) <= BUDGET.frame + 1e-6);
  const slow = lesson.planner.stepsASecond; bench.step = cost; bench.brain = 20 * cost; await run(200);
  assert.ok(lesson.planner.stepsASecond > 2.7 * slow);
});

test('a planner that has heard nothing back for two frames sends nothing more', () => {
  const planner = new Planner(1e6);
  for (let f = 0; f < 50; f++) { planner.frame(); const steps = planner.slice(256, SPEC.world.episode); if (steps) planner.spend('step', 256, steps); }
  assert.ok(planner.waiting <= 3 * BUDGET.frame, `${planner.waiting} ms were waiting`);
  assert.throws(() => { const slow = new Planner(1e5); slow.frame(); slow.slice(4096, 1000); }, /too large/);
  // One stalled slice is forgiven, and a device that keeps stalling is not.
  const stalls = new Planner(1e6), send = (took: number) => { stalls.frame(); const steps = stalls.slice(256, 1000); if (steps) stalls.took('step', 256, steps, stalls.spend('step', 256, steps), took); };
  send(1); send(400); for (let f = 0; f < 40; f++) send(1);
  assert.ok(stalls.stepsASecond > 5e5);
  assert.throws(() => { for (let f = 0; f < 200; f++) send(400); }, /too large/);
});

test('a GPU that stops answering is sent nothing more, not even the replay', async () => {
  const bench = new Bench(1e-3), lesson = new Lesson(async () => bench.pair(), setup());
  await lesson.start();
  let sent = 0;
  // The answers of each frame are never handed over.
  for (let f = 1; f <= 200; f++) { bench.sent = []; lesson.frame(f * 16); await settle(); sent += ms(bench.sent); }
  assert.ok(sent <= 4 * BUDGET.frame, `${sent.toFixed(0)} ms were sent into silence`);
});

test('nothing runs before Play, while paused or while the page is hidden, and it carries on from the same step', async () => {
  const bench = new Bench(1e-3), lesson = new Lesson(async () => bench.pair(), setup());
  assert.deepEqual(await bench.frame(lesson, 16), []);
  await lesson.start();
  let now = 100;
  for (let f = 0; f < 30; f++) await bench.frame(lesson, (now += 16));
  const { generation } = lesson, at = lesson.showing!.at;
  lesson.hide(true);
  for (let f = 0; f < 10; f++) assert.deepEqual(await bench.frame(lesson, (now += 16)), []);
  lesson.hide(false); lesson.pause();
  for (let f = 0; f < 10; f++) assert.deepEqual(await bench.frame(lesson, (now += 16)), []);
  lesson.hide(true); lesson.hide(false);
  assert.deepEqual(await bench.frame(lesson, (now += 16)), [], 'a page that is shown again must not press Play by itself');
  assert.equal(lesson.generation, generation); assert.equal(lesson.showing!.at, at);
  lesson.play();
  assert.ok((await bench.frame(lesson, (now += 16))).length > 0);
});

test('the replay keeps its own time on a 60, a 120 and a slow 20 hertz screen, and shows what was scored', async () => {
  for (const [hertz, lengths] of [[60, 1.2], [120, 1.2], [20, 0.8]] as const) {
    const bench = new Bench(1e-4), lesson = new Lesson(async () => bench.pair(), setup());
    await lesson.start();
    await bench.frame(lesson, 1); const from = lesson.showing!.at;
    for (let f = 1; f <= hertz; f++) await bench.frame(lesson, 1 + (f * 1000) / hertz);
    const lived = (lesson.showing!.at - from) * SPEC.world.dt;
    assert.ok(Math.abs(lived - lengths) < 0.05, `${lived} seconds were shown in one at ${hertz} hertz`);
    assert.equal(lesson.showing!.generation, 1); assert.equal(lesson.proven, null);
    for (let f = 1; f <= 11 * hertz; f++) await bench.frame(lesson, 1001 + (f * 1000) / hertz);
    assert.ok(lesson.showing!.generation > 1);
  }
  const bench = new Bench(1e-4), lesson = new Lesson(async () => bench.pair(), setup());
  await lesson.start();
  const seen = new Set<number>();
  for (let f = 1; f < 2500; f++) { await bench.frame(lesson, (f * 1000) / 60); if (lesson.proven) { assert.equal(lesson.proven.same, true); seen.add(lesson.proven.generation); } }
  assert.ok(seen.size > 4, `only ${seen.size} replays were compared`);
});

test('a lost device is replaced, and learning carries on from the last checkpoint', async () => {
  const benches: Bench[] = [], losses: number[] = [], lesson = new Lesson(async (lost) => { losses.push(lost); const b = new Bench(1e-4); benches.push(b); return b.pair(); }, setup({ method: 'random' }));
  await lesson.start();
  let now = 0;
  const until = async (g: number) => { for (let f = 0; f < 5000 && lesson.generation < g; f++) await benches.at(-1)!.frame(lesson, (now += 16)); };
  await until(6); lesson.setWorld({ ground: groundOf({ kind: 'steps' }) });
  await until(10); lesson.setWorld({ ground: groundOf({ kind: 'tilt', degrees: 5 }) });
  await until(11);
  const before = lesson.curve.slice(0, 8);
  benches[0]!.lose(); await settle(); await settle();
  assert.equal(lesson.generation, 9); assert.deepEqual(lesson.curve, before); assert.equal(lesson.playing, true);
  await until(14);
  assert.deepEqual(losses, [0, 1]); assert.equal(lesson.trouble, null);
  // Blind guessing has no momentum to lose, so its curve must be the one that a run without a loss draws.
  const whole = new Lesson(async () => (benches.push(new Bench(1e-4)), benches.at(-1)!.pair()), setup({ method: 'random' }));
  await whole.start(); now = 0;
  for (let f = 0; f < 5000 && whole.generation < 14; f++) {
    for (const { from, ground } of lesson.worlds.slice(1)) if (whole.generation === from - 1 && whole.worlds.at(-1)!.from < from) whole.setWorld({ ground });
    await benches.at(-1)!.frame(whole, (now += 16));
  }
  // The second change of floor came after the checkpoint, so the new device had to find it again by itself.
  assert.ok(lesson.worlds.length === 3 && lesson.worlds[2]!.from > 9);
  assert.deepEqual(whole.worlds.map((f) => f.from), lesson.worlds.map((f) => f.from));
  assert.deepEqual(lesson.curve.slice(0, 13), whole.curve.slice(0, 13));
});

test('a past generation is rebuilt from its checkpoint, in the world it lived in', async () => {
  const bench = new Bench(1e-4), lesson = new Lesson(async () => bench.pair(), setup());
  await lesson.start();
  let now = 0;
  const frames = async (n: number) => { for (let f = 0; f < n; f++) await bench.frame(lesson, (now += 16)); };
  const until = async (done: () => boolean) => { for (let f = 0; f < 5000 && !done(); f++) await bench.frame(lesson, (now += 16)); };
  await until(() => lesson.generation >= 6);
  lesson.setWorld({ ground: groundOf({ kind: 'steps' }) });
  await until(() => lesson.generation >= 10);
  lesson.show(5); await frames(1);
  assert.equal(lesson.showing!.generation, 5);
  await until(() => lesson.proven?.generation === 5);
  assert.deepEqual(lesson.proven, { generation: 5, same: true });
  // And one from after the floor changed.
  lesson.show(9); await until(() => lesson.proven?.generation === 9);
  assert.deepEqual(lesson.proven, { generation: 9, same: true });
  // Then one from after limits came, a muscle went slack and shoves began. The floor stays as it was.
  lesson.setWorld({ limits: { ...FREE, energy: 1, fragility: 1, weight: 12, shoves: true, joints: 0.1 } }); lesson.setWorld({ pull: Float32Array.of(1, 0, 0.5) });
  const { from, ground } = lesson.worlds.at(-1)!; assert.equal(lesson.worlds.length, 3); assert.equal(ground.floor.kind, 'steps');
  const later = 8 * Math.ceil(from / 8) + 1; await until(() => lesson.generation > later);
  lesson.show(later); await until(() => lesson.proven?.generation === later);
  assert.deepEqual(lesson.proven, { generation: later, same: true });
});

test('a generation that is held walks again and again, and learning goes on beside it', async () => {
  const bench = new Bench(1e-4), lesson = new Lesson(async () => bench.pair(), setup());
  await lesson.start();
  let now = 0;
  const walk = async () => { for (let f = 0; f < 1000 && lesson.showing?.at !== SPEC.world.episode; f++) await bench.frame(lesson, (now += 1000 / 60)); const scores = (await lesson.replay!.scores()).slice(); await bench.frame(lesson, (now += 1000 / 60)); return scores; };
  await bench.frame(lesson, (now += 1000 / 60)); lesson.held = true;
  const { generation } = lesson.showing!, first = await walk(), learned = lesson.generation, second = await walk();
  assert.deepEqual(second, first); assert.equal(lesson.showing!.generation, generation); assert.ok(lesson.generation > learned);
  lesson.held = false;
  for (let f = 0; f < 1000 && lesson.showing!.generation === generation; f++) await bench.frame(lesson, (now += 1000 / 60));
  assert.ok(lesson.showing!.generation > generation, 'let go, the replay shows what is new');
});

test('the newest champion takes the exam whenever the examiner is free, or every one that was picked does', async () => {
  for (const [thorough, at, after] of [[undefined, [1], [1, 5]], [() => true, [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]], [(g: number) => g % 2 === 0, [2, 4], [2, 4]]] as const) {
    const bench = new Bench(1e-5), asked: number[] = [], waiting: (() => void)[] = [], lesson: Lesson = new Lesson(async () => bench.pair(), setup(), { ...(thorough ? { thorough } : {}), examine: (_, world, g) => { assert.equal(world, lesson.worldAt(g)); asked.push(g); return new Promise((done) => waiting.push(() => done({ upright: g, lengths: g }))); } });
    await lesson.start(); let now = 0;
    const until = async (g: number) => { while (lesson.curve.length < g) await bench.frame(lesson, (now += 16)); };
    // The first exam takes as long as five generations.
    await until(5); assert.deepEqual(asked, at);
    lesson.pause(); for (const done of waiting.splice(0)) done(); await settle(); await settle();
    // The swarm stands still now, and its last champion is asked for all the same.
    assert.deepEqual(asked, after); for (const done of waiting.splice(0)) done(); await settle(); await settle();
    assert.deepEqual(lesson.curve.flatMap((g) => (g.exam ? [g.generation] : [])), asked); assert.ok(lesson.curve.every((g) => !g.exam || g.exam.lengths === g.generation)); assert.equal(waiting.length, 0); lesson.dispose();
  }
});

test('runs with food grow longer when practice is over, and the replay goes along', async () => {
  const bench = new Bench(1e-5), eats = setup({ eats: true, limits: { ...FREE, weight: 12 } }), { practice, lesson: life } = FOOD, frame = frameOf(body, [], true), middle = Float32Array.from({ length: brainSize('one-layer', frame) }, (_, i) => (i < brainSize('one-layer', frame) - sensesOf(frame) ? 0.1 : 1)), from = { generation: practice.generations - 1, middle };
  const curve = Array.from({ length: from.generation }, (_, i) => ({ generation: i + 1, champion: 0, median: 0, best: 0, walking: 0 })), lesson = new Lesson(async () => bench.pair(), eats, { from: { curve, middle } }); await lesson.start(); const lengths = new Map<number, number>(), proven = new Set<number>();
  for (let f = 1; f < 4000 && !proven.has(practice.generations + 1); f++) { await bench.frame(lesson, (f * 1000) / 60); const { showing } = lesson; if (showing) lengths.set(showing.generation, showing.long); if (lesson.proven) { assert.ok(lesson.proven.same); if (!proven.has(practice.generations)) lesson.show(practice.generations + 1); proven.add(lesson.proven.generation); } }
  assert.equal(lengths.get(practice.generations), practice.steps); assert.equal(lengths.get(practice.generations + 1), life.steps); assert.ok(proven.has(practice.generations) && proven.has(practice.generations + 1));
  const theirs = await train(new CpuEngine({ lanes }), eats, { generations: from.generation + 3, from }); assert.deepEqual(lesson.curve.slice(from.generation, from.generation + 3).map((g) => g.median), theirs.generations.map((g) => g.median)); lesson.dispose();
});
