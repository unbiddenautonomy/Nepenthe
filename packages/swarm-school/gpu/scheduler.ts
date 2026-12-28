/**
 * Two clocks on one GPU. The learner runs as fast as the device allows, and the replay shows one real generation at
 * watching speed. Each frame the replay goes first, and the learner gets what is left of the frame's budget.
 */
import { frameOf } from '../core/body.ts';
import type { Generation } from '../core/run.ts';
import { keepsCheckpoint, sumUp } from '../core/run.ts';
import { stepsIn, worldIn, type Setup, type Swarm, type Work } from '../core/engine.ts';
import type { Exam } from '../core/exam.ts';
import { eyesShut, HURDLES, isDue, nextLevel, type Tries } from '../core/hurdles.ts';
import { noMemory, weighPairs } from '../core/learners.ts';
import { SPEC } from '../core/spec.ts';
import { worldAt, type Laid, type World } from '../core/world.ts';
import { BUDGET, type Budget } from './budget.ts';

const { dt, tick } = SPEC.world;
/** The replay runs a little faster than life: 5 steps at 60 frames a second. It never hurries to catch up. */
export const WATCH = { speed: 1.2, atOnce: 2 * tick } as const;
/** Turns the frames that pass into steps at watching speed, in whole brain ticks. A replay, a recording and a race each have one. */
export class Pace {
  #last = 0; #owed = 0;
  /** The steps that are due at `now`, a frame's own time, and no more than `left`. */
  due(now: number, left: number): number {
    if (this.#last) this.#owed = Math.min(WATCH.atOnce, this.#owed + ((now - this.#last) * WATCH.speed) / (1000 * dt));
    this.#last = now;
    const steps = Math.min(left, tick * Math.floor(this.#owed / tick));
    this.#owed -= steps;
    return steps;
  }
  /** How much of the next tick has passed, from 0 to 1. */
  get part(): number { return Math.min(1, this.#owed / tick); }
  /** Time passes without anybody watching. */
  rest(): void { this.#last = 0; }
  /** From the start again. */
  again(): void { this.#owed = 0; }
}

/** Decides how much work goes to the GPU. It is told what each piece took, and it reads no clock. */
export class Planner {
  /** What a piece is expected to take: milliseconds a creature-step, and milliseconds a creature for making and moving brains. */
  #cost: Record<Work, number>;
  /** The learner has sent nothing this frame, and owes nothing from the frames before. */
  #fresh = false; #budget: Budget;
  /** Slices of the learner's that have been timed, and how many of the last ones in a row were too long. */
  #timed = 0; #over = 0;
  /** What the frame may still spend. A piece too long for one frame leaves it below zero, and the next frames pay. */
  left = 0;
  /** Planned and not reported back yet, in milliseconds. */
  waiting = 0;
  /** The steps of the learner's last slice. */
  length = 0;
  /** Milliseconds that the work took, and the frames it was spread over, since somebody last asked. */
  #busy = 0; #frames = 0;

  constructor(stepsASecond: number, budget: Budget = BUDGET) { const step = 1000 / stepsASecond; this.#budget = budget; this.#cost = { step, show: step, perturb: 20 * step, update: 20 * step }; }

  /** How many creatures can be replayed at watching speed in half a frame. An even number, and at least two pairs. */
  shown(n: number): number { return Math.max(4, Math.min(n, this.#budget.shown, 2 * Math.floor(this.#budget.frame / 4 / this.planned('show', 1, tick)))); }
  frame(): void { this.#frames++; this.left = Math.min(this.#budget.frame, this.left + this.#budget.frame); this.#fresh = this.left === this.#budget.frame; }
  planned(work: Work, creatures: number, steps = 1): number { return this.#cost[work] * creatures * steps; }
  /** The steps of the learner's next slice, or 0 if it has to wait for a later frame. */
  slice(creatures: number, most: number): number {
    const one = this.planned('step', creatures, tick), room = Math.min(this.#budget.slice, this.left);
    // One late answer proves nothing: the whole computer may have been busy. Five in a row do.
    if (this.#timed ? this.#over >= 5 : one > this.#budget.most) throw new Error(`A swarm of ${creatures} is too large for this device.`);
    if (this.behind || (one > room && !this.#mayRunOver(one))) return 0;
    this.#fresh = false;
    return (this.length = Math.min(most, tick * Math.max(1, Math.floor(room / one))));
  }
  /** Whether a piece that cannot be cut may go now. */
  fits(work: Work, creatures: number): boolean {
    const planned = this.planned(work, creatures);
    if (this.behind || (planned > this.left && !this.#mayRunOver(planned))) return false;
    this.#fresh = false;
    return true;
  }
  spend(work: Work, creatures: number, steps = 1): number { const cost = this.planned(work, creatures, steps); this.left -= cost; this.waiting += cost; return cost; }
  /** A piece is done. Slower than expected is believed at once, up to three times slower, and faster bit by bit. */
  took(work: Work, creatures: number, steps: number, planned: number, ms: number): void {
    const cost = ms / (creatures * steps), now = this.#cost[work]; this.#busy += ms;
    this.waiting = Math.max(0, this.waiting - planned); this.#cost[work] = cost > now ? Math.min(cost, 3 * now) : now + 0.2 * (cost - now);
    if (work === 'step') { this.#timed++; this.#over = ms > this.#budget.most ? this.#over + 1 : 0; }
  }
  /** The milliseconds of work in a frame, on average since the last call. */
  perFrame(): number { const ms = this.#busy / Math.max(1, this.#frames); this.#busy = this.#frames = 0; return ms; }
  get stepsASecond(): number { return 1000 / this.#cost.step; }
  /** A piece that is long and cannot be cut would wait for ever, so it goes first in a frame that owes nothing. */
  #mayRunOver(planned: number): boolean { return this.#fresh && planned > this.#budget.slice; }
  /** More than two frames of work are waiting, so nothing more is sent until answers come. */
  get behind(): boolean { return this.waiting > 2 * this.#budget.frame; }
}

/** The learner's swarm and the replay's, on one device. */
export interface Pair {
  learner: Swarm; replay: Swarm;
  /** Settles when the device is gone. */
  lost: Promise<unknown>;
  /** How fast this device is thought to be, and how much of its time may be used. */
  stepsASecond: number; budget?: Budget;
  /** Another size for the swarm, on a device too slow for the one that was asked for. */
  n?: number;
}
/** The generation on screen, where it is in its test, and how long that is, both in steps. */
export interface Showing { generation: number; at: number; long: number }
/** One generation's scores from both swarms. They should be the same bits. */
interface Proof { generation: number; learner: Float32Array | null; replay: Float32Array | null; }
type Phase = 'make' | 'run' | 'read' | 'move' | 'try';
export interface LessonOptions {
  /** Nobody watches a replay, so the learner gets the whole of the frame's budget. */
  unwatched?: boolean;
  /** Goes on from another run: its curve so far, and its middle brain. */
  from?: { curve: readonly Generation[]; middle: Float32Array };
  /** Holds the exam for a champion. The newest one takes it whenever the examiner is free. */
  examine?: (brain: Float32Array, world: World, generation: number) => Promise<Exam>;
  /** Walks the champion over a few courses that nobody practised. A lesson with hurdles waits for it, because the next course depends on it. */
  tries?: (brain: Float32Array, world: World, seed: number, generation: number) => Promise<Tries>;
  /** The champion of every generation that this picks takes it, however many of them wait, and no other does. */
  thorough?: (generation: number) => boolean;
}

export class Lesson {
  readonly recorded = false;
  planner = new Planner(1);
  /** Creature-steps that the learner has been sent. */
  work = 0;
  curve: Generation[] = []; showing: Showing | null = null;
  /** The last replay that was compared with the learner, and whether the two had the same scores to the bit. */
  proven: { generation: number; same: boolean } | null = null;
  playing = false; hidden = false;
  /** Somebody follows one creature, so the generation on screen walks again and again until they let go. */
  held = false;
  /** How often a device was lost, and what went wrong if the lesson can no longer run. */
  losses = 0; trouble: Error | null = null;
  #open: (losses: number) => Promise<Pair>; #setup: Setup; #pair: Pair | null = null; #life = 0;
  #generation = 1; #phase: Phase = 'make'; #at = 0; #scores: Float32Array | null = null; #memory = noMemory();
  #checkpoints = new Map<number, Float32Array>(); #worlds: Laid[]; #under: World | null = null;
  /** The champion's brain in some of the generations: those on screen, and those that can be rebuilt. */
  readonly brains = new Map<number, Float32Array>();
  /** The learner's scores for each generation that can be rebuilt, so that a rebuilt one is proven too. */
  #scored = new Map<number, Float32Array>(); #proof: Proof | null = null; #shown = 0;
  #pace = new Pace(); #asked: number | null = null; #unwatched: boolean; #examine: LessonOptions['examine']; #tries: LessonOptions['tries']; #thorough: LessonOptions['thorough']; #examining = 0;

  /** `open` makes both swarms on a new device. It is told how many were lost, and may answer with the twin. */
  constructor(open: (losses: number) => Promise<Pair>, setup: Setup, { unwatched = false, from, examine, tries, thorough }: LessonOptions = {}) {
    this.#open = open; this.#setup = setup; this.#worlds = [{ from: 1, ...worldIn(setup) }]; this.#unwatched = unwatched; this.#examine = examine; this.#tries = tries; this.#thorough = thorough;
    if (from) { this.curve = [...from.curve]; this.#hold(from.curve.length, from.middle); }
  }

  get generation(): number { return this.#generation; }
  /** Whether its creatures have to eat. */
  get eats(): boolean { return this.#setup.eats ?? false; }
  /** Whether they learn on a course of hurdles and bars. */
  get sees(): boolean { return this.#setup.sees ?? false; }
  get checkpoints(): ReadonlyMap<number, Float32Array> { return this.#checkpoints; }
  get replay(): Swarm | null { return this.#pair?.replay ?? null; }
  /** How many creatures the replay has. The first pairs of the learner's swarm, champion included. */
  get shown(): number { return this.#shown; }

  /** What the swarm has learned so far, and after how many generations. Nothing before the first one is over. */
  async champion(): Promise<{ generation: number; brain: Float32Array } | null> {
    const generation = this.curve.length;
    return generation && this.#pair ? { generation, brain: await this.#pair.learner.middle() } : null;
  }

  async start(): Promise<void> { await this.#begin(); this.play(); }
  play(): void { this.playing = true; this.#pace.rest(); }
  pause(): void { this.playing = false; }
  /** The page was hidden or shown again. Learning carries on only if it was playing. */
  hide(hidden: boolean): void { this.hidden = hidden; this.#pace.rest(); }
  /** Every world that a generation of this lesson lived in, in order. */
  get worlds(): readonly Laid[] { return this.#worlds; }
  worldAt(g: number): Laid { return worldAt(this.#worlds, g)!; }
  /** Changes some of the world, from the next generation on. */
  setWorld(change: Partial<World>): void {
    const from = this.#generation + (this.#phase === 'make' ? 0 : 1), world = { ...this.worldAt(from), ...change, from };
    // After a lost device the swarm learns some generations again. What was laid behind this one is worked out anew.
    this.#worlds = [...this.#worlds.filter((w) => w.from < from), world];
  }
  /** Replays the generation nearest to g that can be rebuilt. */
  show(g: number): void { this.#asked = [...this.#checkpoints.keys()].reduce((best, c) => (Math.abs(c + 1 - g) < Math.abs(best + 1 - g) ? c : best), 0); }
  dispose(): void { this.#life++; this.playing = false; this.#pair?.learner.dispose(); this.#pair?.replay.dispose(); this.#pair = null; }

  /** Sends one frame's work. `now` is the frame's own time, in milliseconds. */
  frame(now: number): void {
    if (!this.playing || this.hidden || !this.#pair) return;
    this.planner.frame();
    try { if (!this.#unwatched) this.#replay(this.#pair, now); while (this.#learn(this.#pair)); } catch (e) { this.trouble = e as Error; this.playing = false; }
  }

  #replay({ replay }: Pair, now: number): void {
    if (this.#asked !== null) {
      const from = this.#asked, brain = this.#checkpoints.get(from)!; this.#asked = null;
      replay.setMiddle(brain); replay.setWorld(this.worldAt(from + 1)); this.#send('perturb', replay, this.#shown, 1, () => replay.perturb(from + 1)); replay.reset();
      this.#show(from + 1);
    }
    if (this.held && this.showing && this.showing.at === this.showing.long) { replay.reset(); this.#show(this.showing.generation); }
    const { showing } = this, steps = this.#pace.due(now, showing && !this.planner.behind ? showing.long - showing.at : 0);
    if (!showing || !steps) return;
    showing.at += steps; this.#send('show', replay, this.#shown, steps, () => replay.step(steps));
    const proof = this.#proof;
    if (showing.at === showing.long && proof) replay.scores().then((scores) => { proof.replay = scores; this.#compare(proof); }, () => {});
  }

  /** One piece of the learner's work. False when the frame has no more room, or an answer is awaited. */
  #learn({ learner, replay }: Pair): boolean {
    const { n, method } = this.#setup, { planner } = this, long = stepsIn(this.#setup, this.#generation);
    if (this.#phase === 'make') {
      if (!planner.fits('perturb', n)) return false;
      // Asked for each generation and not once at the change, so that a run taken up again from a checkpoint finds its changes.
      const world = this.worldAt(this.#generation);
      if (world !== this.#under) { learner.setWorld(world); this.#under = world; }
      this.#send('perturb', learner, n, 1, () => learner.perturb(this.#generation)); learner.reset();
      if (!this.showing || (this.showing.at >= this.showing.long && !this.held)) { replay.take(learner); replay.reset(); this.#show(this.#generation); this.#keep(this.#generation - 1, false); }
      this.#phase = 'run'; this.#at = 0;
      return true;
    }
    if (this.#phase === 'run') {
      const steps = planner.slice(n, long - this.#at);
      if (!steps) return false;
      this.#send('step', learner, n, steps, () => learner.step(steps)); this.#at += steps; this.work += n * steps;
      if (this.#at < long) return true;
      const life = this.#life; this.#phase = 'read';
      learner.scores().then((scores) => { if (life !== this.#life) return; this.#scores = scores; this.#phase = 'move'; }, () => {});
      return false;
    }
    if (this.#phase === 'try' || this.#phase === 'read' || !this.#scores || !planner.fits('update', n)) return false;
    const g = this.#generation, scores = this.#scores, weights = weighPairs(method, scores, this.#memory); this.#scores = null;
    this.#send('update', learner, n, 1, () => learner.update(weights));
    const now = sumUp(scores, g, method === 'random' ? this.#memory.best : scores[0]!), { level } = this.worldAt(g); if (level) now.level = level;
    this.curve.push(now); this.#test();
    if (this.#proof?.generation === g) { this.#proof.learner = scores; this.#compare(this.#proof); }
    if (g === 1 || keepsCheckpoint(g - 1)) this.#scored.set(g, scores);
    if (this.sees && isDue(g)) { this.#phase = 'try'; void this.#try(learner, g); return false; }
    if (keepsCheckpoint(g)) this.#keep(g);
    this.#generation++; this.#phase = 'make';
    return true;
  }
  /** The course begins, with the swarm's eyes shut until it learns to use them, or the champion tries it and it changes. The next generation waits for that. */
  async #try(learner: Swarm, g: number): Promise<void> {
    const life = this.#life, world = this.worldAt(g), { body, brain, seed, eats } = this.#setup;
    try {
      const middle = await learner.middle(), begins = !world.level, level = begins ? HURDLES.begins : nextLevel(world.level!, await this.#tries!(middle, world, seed, g)); if (life !== this.#life) return;
      if (begins) learner.setMiddle(eyesShut(middle, brain, frameOf(body, [], eats, true)));
      const next = this.worldAt(g + 1).level; if (next?.up !== level.up || next.under !== level.under) this.setWorld({ level });
    } catch (e) { if (life === this.#life) { this.trouble = e as Error; this.playing = false; } return; }
    if (keepsCheckpoint(g)) this.#keep(g);
    this.#generation = g + 1; this.#phase = 'make';
  }

  #send(work: Work, to: Swarm, creatures: number, steps: number, go: () => void): void {
    const planned = this.planner.spend(work, creatures, steps), life = this.#life;
    to.spent = (ms) => { if (life === this.#life) this.planner.took(work, creatures, steps, planned, ms); };
    go(); to.spent = null;
  }
  /** The exam of the champion that the last generation left. */
  #test(): void {
    const now = this.curve.at(-1)!, life = this.#life;
    if (!this.#examine || (this.#thorough ? !this.#thorough(now.generation) : this.#examining)) return;
    this.#examining++;
    void this.#pair!.learner.middle().then((brain) => this.#examine!(brain, this.worldAt(now.generation), now.generation)).then((exam) => { now.exam = exam; }).catch(() => {}).finally(() => {
      this.#examining--;
      // While this one was examined the swarm went on. So the newest champion is never left without a mark.
      if (life === this.#life && !this.#thorough && this.#pair && this.curve.at(-1) !== now) this.#test();
    });
  }
  /** Reads the middle brain after g generations, which leads generation g + 1. */
  #keep(g: number, checkpoint = true): void { const life = this.#life; void this.#pair!.learner.middle().then((brain) => { if (life !== this.#life) return; if (checkpoint) this.#hold(g, brain); else this.brains.set(g + 1, brain); }, () => {}); }
  #hold(g: number, brain: Float32Array): void { this.#checkpoints.set(g, brain); this.brains.set(g + 1, brain); }
  #show(generation: number): void { this.showing = { generation, at: 0, long: stepsIn(this.#setup, generation) }; this.#proof = { generation, learner: this.#scored.get(generation) ?? (this.#proof?.generation === generation ? this.#proof.learner : null), replay: null }; this.#pace.again(); }
  #compare({ generation, learner, replay }: Proof): void {
    if (!learner || !replay) return;
    const a = new Uint32Array(replay.buffer, replay.byteOffset, replay.length), b = new Uint32Array(learner.buffer, learner.byteOffset, replay.length);
    this.proven = { generation, same: a.every((bits, i) => bits === b[i]) };
  }

  /** Both swarms on a new device, from the last checkpoint or from the start. */
  async #begin(): Promise<void> {
    const life = ++this.#life, pair = await this.#open(this.losses);
    if (life !== this.#life) { pair.learner.dispose(); pair.replay.dispose(); return; }
    const from = Math.max(0, ...this.#checkpoints.keys()), world = this.worldAt(from + 1);
    if (pair.n) this.#setup = { ...this.#setup, n: pair.n };
    this.planner = new Planner(pair.stepsASecond, pair.budget); this.#shown = this.#unwatched ? 4 : this.planner.shown(this.#setup.n);
    await pair.learner.setup({ ...this.#setup, ...world }); await pair.replay.setup({ ...this.#setup, ...world, n: this.#shown });
    if (life !== this.#life) { pair.learner.dispose(); pair.replay.dispose(); return; }
    if (from) pair.learner.setMiddle(this.#checkpoints.get(from)!); else this.#hold(0, await pair.learner.middle());
    this.#generation = from + 1; this.#phase = 'make'; this.#at = 0; this.#scores = null; this.#proof = null; this.showing = null;
    this.#under = world; this.curve.length = from; this.#memory = noMemory();
    // What was learned after the checkpoint is learned again.
    for (const g of this.brains.keys()) if (g > from + 1) this.brains.delete(g);
    if (this.#setup.method === 'random' && from) this.#memory.best = this.curve[from - 1]!.champion;
    this.#pair = pair;
    void pair.lost.then(() => { if (this.#pair !== pair) return; this.#pair = null; this.losses++; this.#begin().catch((e: Error) => { this.trouble = e; this.playing = false; }); });
  }
}
