/**
 * Is the GPU running the same world as the twin? Every program is started from the same numbers as the twin's
 * function of the same name, and the two answers are compared. It runs in a build and on a visitor's own device.
 */
import { frameOf, type Body } from '../core/body.ts';
import { stepsIn, type Method, type Setup } from '../core/engine.ts';
import { FLOORS, groundOf, type Floor } from '../core/ground.ts';
import { brainSize, sensesOf, type BrainKind } from '../core/brain.ts';
import { courseKey, layOut } from '../core/hurdles.ts';
import { noMemory, weighPairs } from '../core/learners.ts';
import { noise } from '../core/rng.ts';
import { FOOD } from '../core/food.ts';
import { MARK, marksAt, MEAL, mealsAt, stride } from '../core/sim.ts';
import { sumUp, train } from '../core/run.ts';
import { SPEC } from '../core/spec.ts';
import { FREE, STOPS } from '../core/world.ts';
import { CpuEngine } from '../twin/engine.ts';
import { GpuEngine, type Pipelines } from './engine.ts';

export interface Check { name: string; ok: boolean; found: string }
const N = 256, EPISODE = SPEC.world.episode;
/** Swarms of N that the medians of whole episodes are taken over. */
const DRAWS = 8;

/** The furthest apart that two lists get, leaving out what `skip` says. */
const furthest = (a: Float32Array, b: Float32Array, skip: (i: number) => boolean = () => false): number => { let most = 0; for (let i = 0; i < a.length; i++) if (!skip(i)) most = Math.max(most, Math.abs(a[i]! - b[i]!)); return a.length === b.length ? most : Infinity; };
const sameBits = (a: Float32Array, b: Float32Array) => { const p = new Uint32Array(a.buffer, a.byteOffset, a.length), q = new Uint32Array(b.buffer, b.byteOffset, b.length); return p.length === q.length && p.every((n, i) => n === q[i]); };
const shown = (n: number) => (n === 0 ? 'no difference' : `${n.toExponential(1)} apart at most`);

/** `most` is the most steps that this device may be given in one call, for the slow ones. */
export async function parity(device: GPUDevice, pipelines: Pipelines, bodies: readonly Body[], { workgroup = 64, most = EPISODE as number } = {}): Promise<Check[]> {
  const checks: Check[] = [], gpu = new GpuEngine(device, pipelines, workgroup), cpu = new CpuEngine();
  const say = (name: string, ok: boolean, found: string) => checks.push({ name, ok, found });
  const both = async (s: Setup) => { await gpu.setup(s); await cpu.setup(s); };
  const setup = (body: Body, method: Method, brain: BrainKind, kind: 'flat' | 'steps' = 'flat'): Setup => ({ body, ground: groundOf({ kind }), brain, method, n: N, seed: 20261227 });
  /** Brains wide enough to move a body well about, with their senses on a scale, the same on both. */
  const stir = (body: Body, brain: BrainKind, eats = false, sees = false) => {
    const frame = frameOf(body, [], eats, sees), size = brainSize(brain, frame), senses = sensesOf(frame), m = Float32Array.from({ length: size }, (_, j) => (j < size - 2 * senses ? 0.4 : j < size - senses ? 0.1 : 1) * noise(5, 1, 1, j)).map((n, j) => (j < size - senses ? n : 0.5 + Math.abs(n)));
    gpu.setMiddle(m); cpu.setMiddle(m);
  };

  // Perturb, then update, for each method.
  let made = 0, moved = 0;
  for (const body of bodies) for (const [method, brain] of [['ars', 'network'], ['es', 'one-layer'], ['random', 'network']] as const) {
    await both(setup(body, method, brain)); stir(body, brain);
    gpu.perturb(7); cpu.perturb(7);
    made = Math.max(made, furthest(await gpu.read('brains'), cpu.brains));
    const weights = Float32Array.from({ length: N / 2 }, (_, p) => (method === 'random' ? (p === 9 ? -1 : 0) : method === 'ars' && p % 4 ? 0 : noise(6, 1, 1, p) * (method === 'ars' ? 0.03 : 0.4)));
    // Something to move the scale of the senses by: a few ticks of what a creature may feel.
    cpu.felt.forEach((_, k) => { cpu.felt[k] = k < cpu.felt.length - 2 ? (k % 2 ? 9 : 2) * Math.abs(noise(8, 1, 1, k)) + (k % 2 ? 3 : 0) : 7 * ((k + 1) % 2); }); gpu.write('felt', cpu.felt);
    // From the same brains, so that this measures the update and nothing before it.
    gpu.write('brains', cpu.brains);
    for (let i = 0; i < 2; i++) { gpu.update(weights); cpu.update(weights); }
    moved = Math.max(moved, furthest(await gpu.middle(), await cpu.middle()));
  }
  say('Perturb: every brain number', made <= 1e-5, shown(made)); say('Update: every number of the middle brain, for each method', moved <= 1e-5, shown(moved));

  /** Slices that this device may be given. */
  const slices = [EPISODE, 100, 5].filter((s) => s <= most);

  // From a state 200 steps into an episode: one step, then fifty.
  let one = 0, fifty = 0;
  for (const body of bodies) for (const [brain, floor] of [['network', 'flat'], ['one-layer', 'steps'], ['no-metronome', 'flat']] as const) {
    await both(setup(body, 'ars', brain, floor)); stir(body, brain); cpu.perturb(3); gpu.write('brains', cpu.brains);
    const frame = frameOf(body), wide = stride(frame), muscle = (i: number) => i % wide >= frame.points * 4, still = (i: number) => muscle(i) || i % 4 > 1;
    cpu.step(200);
    for (const steps of [1, 50]) {
      const from = cpu.state.slice(), at = cpu.at;
      gpu.write('state', from); gpu.at = at; gpu.run(steps); cpu.run(steps);
      const state = await gpu.read('state');
      if (steps === 1) one = Math.max(one, furthest(state, cpu.state, muscle)); else fifty = Math.max(fifty, furthest(state, cpu.state, still));
      cpu.state.set(from); cpu.at = at;
    }
  }
  say('One step from the same state: every position and velocity', one <= 1e-5, shown(one)); say('Fifty steps from the same state: every position', fifty <= 1e-3, shown(fifty));

  // The same under limits: two creatures at two weights, shoved four times a walk, and one of the two with a weak foot. Some of them have fallen by then and some have not.
  // Then one that has to eat, in practice and in life, and two on a course.
  const limited = [...bodies.slice(0, 2).flatMap((body, i) => [12, 48].map((weight): Setup => {
    const frame = frameOf(body), pull = i ? Float32Array.from({ length: frame.muscles }, (_, m) => { const s = frame.muscle.indexOf(m); return frame.a[s] === 0 || frame.b[s] === 0 ? 0.35 : 1; }) : null;
    return { ...setup(body, 'ars', 'network'), limits: { energy: 1, fragility: 1, weight, shoves: true, air: STOPS.air[weight === 12 ? 2 : 3], joints: STOPS.joints[1], grip: weight === 12 ? 1 : 0.3 }, pull };
  })).map((s) => ({ s, g: 3 })), ...[3, FOOD.practice.generations + 1].map((g) => ({ s: { ...setup(bodies[1]!, 'ars', 'network'), eats: true, limits: { ...FREE, weight: 12, fragility: 1 as const, air: STOPS.air[2], joints: STOPS.joints[2] } }, g })), ...bodies.slice(0, 2).map((body) => ({ s: { ...setup(body, 'ars', 'network'), sees: true, level: { up: 0.2, under: 0.8 }, limits: { ...FREE, weight: 12, fragility: 1 as const, air: STOPS.air[2], joints: STOPS.joints[2] } }, g: 3 }))];
  let apartOne = 0, bumped = 0, met = 0, meals = 0, eaten = 0, fed = 0, apartFifty = 0, spent = 0, wrongEnds = 0, ended = 0, whole = 0; const equal: number[] = [];
  for (const { s, g } of limited) {
    const frame = frameOf(s.body, [], s.eats, s.sees), food = mealsAt(frame), long = stepsIn(s, g), wide = stride(frame), marks = marksAt(frame), kind = (i: number) => i % wide, place = (i: number) => kind(i) >= frame.points * 4 || i % 4 > 1;
    await both(s); stir(s.body, 'network', s.eats, s.sees); cpu.perturb(g); gpu.perturb(g); gpu.write('brains', cpu.brains); cpu.reset(); gpu.reset(); cpu.step(200);
    // On a course everybody is put down somewhere along it, on the hurdles, in the bars and in between.
    const way = s.level ? layOut(frame, courseKey(s.seed, g), s.level) : null;
    if (way) for (let c = 0; c < N; c++) for (let p = 0; p < frame.points; p++) cpu.state[c * wide + 4 * p] = cpu.state[c * wide + 4 * p]! + (10 * c) / N;
    for (const steps of [1, 50]) {
      const from = cpu.state.slice(), at = cpu.at;
      gpu.write('state', from); gpu.at = at; gpu.run(steps); cpu.run(steps);
      const state = await gpu.read('state');
      if (steps === 1) apartOne = Math.max(apartOne, furthest(state, cpu.state, (i) => kind(i) >= frame.points * 4)); else apartFifty = Math.max(apartFifty, furthest(state, cpu.state, place));
      for (let i = marks; i < state.length; i += wide) { spent = Math.max(spent, Math.abs(state[i + MARK.work]! / cpu.state[i + MARK.work]! - 1)); if (state[i + MARK.over] !== cpu.state[i + MARK.over]) wrongEnds++; }
      if (way && steps === 1) {
        bumped = Math.max(bumped, furthest(state, cpu.state, (i) => kind(i) >= marks)); const { things, over } = way.hurdles!, cell = (x: number) => Math.floor((x - SPEC.floor.start) / SPEC.floor.cell);
        for (let c = 0; c < N; c++) for (let p = 0; p < frame.points; p++) { const x = cpu.state[c * wide + 4 * p]!, y = cpu.state[c * wide + 4 * p + 1]!, thing = things.find(({ front, back }) => x > front && x < back); if (thing && Math.abs(y - (thing.kind === 'bar' ? over : way.height)[cell(x)]!) < 1e-5) met++; }
      }
      if (steps === 1) meals = Math.max(meals, furthest(state, cpu.state, (i) => kind(i) < food || kind(i) >= marks));
      cpu.state.set(from); cpu.at = at;
    }
    const runs: Float32Array[] = [];
    for (const slice of slices.slice(0, 2)) { gpu.reset(); for (let at = 0; at < long; at += slice) gpu.step(Math.min(slice, long - at)); runs.push(await gpu.read('state')); }
    if (!runs.every((r) => sameBits(r, runs[0]!))) wrongEnds += N;
    cpu.reset(); cpu.step(long);
    const ours = await gpu.scores(), theirs = await cpu.scores(), sorted = theirs.toSorted((a, b) => a - b), spread = sorted[Math.floor(N * 0.9)]! - sorted[Math.floor(N * 0.1)]!;
    whole = Math.max(whole, Math.abs(sumUp(ours, 0, 0).median - sumUp(theirs, 0, 0).median) / spread); equal.push(ours.filter((score, i) => score === theirs[i]).length);
    for (let i = marks; i < cpu.state.length; i += wide) ended += cpu.state[i + MARK.over]!;
    if (s.eats) {
      for (let i = food; i < cpu.state.length; i += wide) eaten += cpu.state[i + MEAL.ateAhead]! + cpu.state[i + MEAL.ateBehind]!;
      const pairs = weighPairs(s.method, theirs, noMemory()); cpu.update(pairs); gpu.update(pairs); fed = Math.max(fed, furthest(await gpu.middle(), await cpu.middle()));
    }
  }
  say('Under limits: one step from the same state, then fifty', apartOne <= 1e-5 && apartFifty <= 1e-3, `${shown(apartOne)}, then ${shown(apartFifty)}`);
  say('Under limits: the work done, and whose run is over', spent <= 1e-4 && wrongEnds === 0, `the work differs by ${(100 * spent).toFixed(4)}% at most, and ${wrongEnds} runs ended on one side alone`);
  say('With food: what a creature keeps of its meals after a step', meals <= 1e-4 && eaten > 50, `${shown(meals)}. ${eaten} pieces were eaten`);
  say('With food: the next middle brain, whose two new senses keep their scale', fed <= 1e-4, shown(fed));
  say('On a course: every number of a creature after a step, when it is put down on a hurdle or in a bar', bumped <= 1e-4 && met > 50, `${shown(bumped)}. ${met} points were pressed against one`);
  say('Under limits: whole episodes', whole < 0.05, `the medians are ${(100 * whole).toFixed(2)}% of the swarm's spread apart at most. ${ended} of ${N * limited.length} runs ended early. Creatures with the very same score: ${equal.join(', ')} of ${N}`);

  // The same episode cut into slices of three lengths, and against the twin.
  let alike = true;
  const apart: number[] = [], exact: number[] = [];
  for (const body of bodies) {
    await both(setup(body, 'ars', 'network')); stir(body, 'network'); cpu.perturb(3); gpu.write('brains', cpu.brains);
    const runs: Float32Array[] = [];
    for (const slice of slices) { gpu.reset(); for (let at = 0; at < EPISODE; at += slice) gpu.step(slice); runs.push(await gpu.read('state')); }
    alike &&= runs.every((r) => sameBits(r, runs[0]!));
    // One digit in the last place sends single creatures elsewhere, and the middle of 256 of them moves by 3% or more in one run of four, on the twin alone. So the two medians are taken over many more.
    const ours: number[] = [], theirs: number[] = [];
    for (let draw = 3; draw < 3 + DRAWS; draw++) {
      cpu.perturb(draw); gpu.write('brains', cpu.brains);
      gpu.reset(); for (let at = 0; at < EPISODE; at += slices[0]!) gpu.step(slices[0]!);
      cpu.reset(); cpu.step(EPISODE);
      ours.push(...await gpu.scores()); theirs.push(...await cpu.scores());
    }
    const sorted = theirs.toSorted((a, b) => a - b), spread = sorted[Math.floor(sorted.length * 0.9)]! - sorted[Math.floor(sorted.length * 0.1)]!;
    // The median can sit near zero for an untrained swarm, so the difference is taken against the larger of the median and the swarm's spread.
    const g = sumUp(Float32Array.from(ours), 0, 0).median, c = sumUp(Float32Array.from(theirs), 0, 0).median;
    apart.push(Math.abs(g - c) / Math.max(Math.abs(c), spread)); exact.push(ours.filter((s, i) => s === theirs[i]).length);
  }
  say(`An episode in slices of ${slices.join(', ')} steps: the same bits`, alike, alike ? 'identical' : 'different');
  say('Whole episodes: the two swarms\' median scores', Math.max(...apart) < 0.03, `${(100 * Math.max(...apart)).toFixed(2)}% apart at most. Creatures with the very same score: ${exact.join(', ')} of ${N * DRAWS}`);

  // Two short runs, from start to finish.
  const run = () => train(gpu, setup(bodies[0]!, 'ars', 'network'), { generations: 20, slice: 50 }), first = await run(), second = await run();
  const same = sameBits(first.middle, second.middle) && first.generations.every((g, i) => g.median === second.generations[i]!.median);
  say('Two runs of 20 generations: the same bits', same, same ? 'identical' : 'different');

  // What those 20 generations learned, put on every floor that a visitor can lay.
  const floors: Floor[] = [...FLOORS.filter((kind) => kind !== 'tilt').map((kind) => ({ kind })), ...[-SPEC.floor.steepest, SPEC.floor.steepest].map((degrees) => ({ kind: 'tilt' as const, degrees }))];
  let off = 0, swarm = 0;
  const walked: string[] = [];
  for (const floor of floors) {
    await both({ ...setup(bodies[0]!, 'ars', 'network'), ground: groundOf(floor) });
    for (const e of [gpu, cpu]) { e.setMiddle(first.middle); e.perturb(21); e.reset(); for (let at = 0; at < EPISODE; at += 50) e.step(50); }
    const ours = await gpu.scores(), theirs = await cpu.scores();
    off = Math.max(off, Math.abs(ours[0]! - theirs[0]!)); swarm = Math.max(swarm, Math.abs(sumUp(ours, 0, 0).median - sumUp(theirs, 0, 0).median));
    walked.push(`${floor.kind}${floor.degrees ? ` ${floor.degrees}` : ''} ${theirs[0]!.toFixed(1)}`);
  }
  say('A champion on every floor: how far it gets', off <= 0.5 && swarm <= 0.1, `${shown(off)}. In body lengths: ${walked.join(', ')}`);
  gpu.dispose(); cpu.dispose();
  return checks;
}
