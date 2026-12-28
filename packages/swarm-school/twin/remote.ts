/** The page's end of the twin's thread. It looks like any other swarm to the scheduler. */
import type { Body } from '../core/body.ts';
import type { BrainKind } from '../core/brain.ts';
import type { Setup, Swarm } from '../core/engine.ts';
import type { Exam } from '../core/exam.ts';
import type { World } from '../core/world.ts';

type Go =
  | { go: 'setup'; setup: Setup } | { go: 'world'; world: World } | { go: 'perturb'; generation: number } | { go: 'step'; steps: number }
  | { go: 'examine'; body: Body; kind: BrainKind; eats: boolean; brain: Float32Array; world: World; blind: boolean }
  | { go: 'update'; weights: Float32Array } | { go: 'put'; brain: Float32Array } | { go: 'reset' | 'take' | 'scores' | 'middle' | 'state' };
export type Asked = Go & { swarm: 0 | 1; id: number; timed: boolean };
export interface Told { id: number; numbers?: Float32Array; ms?: number; exam?: Exam }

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
/** An examiner in a thread of its own, for one body and one kind of brain at a time. */
export function remoteExaminer(thread: Thread): (body: Body, kind: BrainKind, eats?: boolean) => Examine {
  const ask = asker(thread)(0);
  return (body, kind, eats = false) => (brain, world, blind = false) => new Promise((done) => ask({ go: 'examine', body, kind, eats, brain, world, blind }, ({ exam }) => done(exam!)));
}
