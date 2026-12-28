/** The page's end of the twin's thread. It looks like any other swarm to the scheduler. */
import type { Body } from '../core/body.ts';
import type { BrainKind } from '../core/brain.ts';
import type { Setup, Swarm } from '../core/engine.ts';
import type { Exam } from '../core/exam.ts';
import type { Tries } from '../core/hurdles.ts';
import type { World } from '../core/world.ts';
import type { Raised } from './raise.ts';

/** Whose brains they are: a body, a kind of brain, and which senses it has besides those of its own. */
export interface Judged { body: Body; kind: BrainKind; eats?: boolean | undefined; sees?: boolean | undefined }
type Go =
  | { go: 'setup'; setup: Setup } | { go: 'world'; world: World } | { go: 'perturb'; generation: number } | { go: 'step'; steps: number }
  | { go: 'examine'; of: Judged; brain: Float32Array; world: World; blind: boolean }
  | { go: 'try'; of: Judged; brain: Float32Array; world: World; seed: number; generation: number }
  | { go: 'raise'; setup: Setup; generations: number }
  | { go: 'update'; weights: Float32Array } | { go: 'put'; brain: Float32Array } | { go: 'reset' | 'take' | 'scores' | 'middle' | 'state' };
export type Asked = Go & { swarm: 0 | 1; id: number; timed: boolean };
export interface Told { id: number; numbers?: Float32Array; ms?: number; exam?: Exam; tries?: Tries; raised?: Raised }

/** What a thread is, to this file. Node's own kind will do for a test. */
export interface Thread { postMessage(message: Asked): void; addEventListener(type: 'message', heard: (event: { data: Told }) => void): void }

class RemoteSwarm implements Swarm {
  readonly kind = 'cpu';
  spent: ((milliseconds: number) => void) | null = null;
  #ask: (go: Go, answer?: (told: Told) => void, timed?: boolean) => void;
  constructor(ask: (go: Go, answer?: (told: Told) => void, timed?: boolean) => void) { this.#ask = ask; }

  setup(setup: Setup): Promise<void> { return new Promise((done) => this.#ask({ go: 'setup', setup }, () => done())); }
  setWorld(world: World): void { this.#ask({ go: 'world', world }); }
  perturb(generation: number): void { this.#work({ go: 'perturb', generation }); }
  reset(): void { this.#ask({ go: 'reset' }); }
  step(steps: number): void { this.#work({ go: 'step', steps }); }
  update(weights: Float32Array): void { this.#work({ go: 'update', weights }); }
  /** The thread holds two swarms, so the other one is the only one there is. */
  take(): void { this.#ask({ go: 'take' }); }
  setMiddle(brain: Float32Array): void { this.#ask({ go: 'put', brain }); }
  scores(): Promise<Float32Array> { return this.#read('scores'); }
  middle(): Promise<Float32Array> { return this.#read('middle'); }
  /** Where every creature is, for drawing. */
  state(): Promise<Float32Array> { return this.#read('state'); }
  dispose(): void {}

  #read(go: 'scores' | 'middle' | 'state'): Promise<Float32Array> { return new Promise((done) => this.#ask({ go }, ({ numbers }) => done(numbers!))); }
  #work(go: Go): void { const { spent } = this; this.#ask(go, spent ? ({ ms }) => spent(ms!) : undefined, spent !== null); }
}
export type { RemoteSwarm };

/** Asks a thread, and hands each answer to whoever asked for it. */
function asker(thread: Thread): (swarm: 0 | 1) => (go: Go, answer?: (told: Told) => void, timed?: boolean) => void {
  const waiting = new Map<number, (told: Told) => void>();
  let next = 0;
  thread.addEventListener('message', ({ data }) => { const answer = waiting.get(data.id); waiting.delete(data.id); answer?.(data); });
  return (swarm) => (go, answer, timed = false) => { const id = next++; if (answer) waiting.set(id, answer); thread.postMessage({ ...go, swarm, id, timed }); };
}
/** The learner and the replay in one thread. */
export function twinPair(thread: Thread): { learner: RemoteSwarm; replay: RemoteSwarm } { const ask = asker(thread); return { learner: new RemoteSwarm(ask(0)), replay: new RemoteSwarm(ask(1)) }; }
/** Holds the exam for one brain. `blind` hides from a creature that eats where its food lies. */
export type Examine = (brain: Float32Array, world: World, blind?: boolean) => Promise<Exam>;
/** Walks a champion over a few courses that nobody practised. */
export type Try = (brain: Float32Array, world: World, seed: number, generation: number) => Promise<Tries>;
/** An examiner in a thread of its own, for one body and one kind of brain at a time. */
export function remoteExaminer(thread: Thread): (of: Judged) => { examine: Examine; tries: Try } {
  const ask = asker(thread)(0);
  return (of) => ({
    examine: (brain, world, blind = false) => new Promise((done) => ask({ go: 'examine', of, brain, world, blind }, ({ exam }) => done(exam!))),
    tries: (brain, world, seed, generation) => new Promise((done) => ask({ go: 'try', of, brain, world, seed, generation }, ({ tries }) => done(tries!))),
  });
}
/** Teaches a body from nothing in a thread of its own, one after the other. */
export function remoteRaiser(thread: Thread): (setup: Setup, generations: number) => Promise<Raised> {
  const ask = asker(thread)(0);
  return (setup, generations) => new Promise((done) => ask({ go: 'raise', setup, generations }, ({ raised }) => done(raised!)));
}
