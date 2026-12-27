/** Every run the Board needs. The recorder reads this list, and nothing in it knows where it is recorded. */
import type { Body } from '../core/body.ts';
import type { BrainKind } from '../core/brain.ts';
import type { Method } from '../core/engine.ts';
import type { Floor } from '../core/ground.ts';
import type { Limits } from '../core/world.ts';
import { drawn } from '../zoo/house.ts';

export const BOARD = {
  /** Twenty seeds that no setting was ever chosen on. */
  firstSeed: 1001, seeds: 20,
  /** The learning check, the settings and the lessons all use this size. */
  n: 1024, generations: 60,
  /** How long a flat champion's swarm learns on each other floor. */
  relearn: 30,
  floors: [{ kind: 'tilt', degrees: 5 }, { kind: 'tilt', degrees: -5 }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }] as const satisfies readonly Floor[],
  /** The swarms that are compared for size, on two creatures, and the most generations each may take. The Board's usual size is not run twice. */
  sizes: [{ n: 256, generations: 120 }, { n: 4096, generations: 60 }, { n: 16384, generations: 40 }], sizedOn: ['dog', 'hopper'],
} as const;

/** One line of the plan: twenty runs that differ only in their seed. */
export interface Group {
  id: string; body: Body; method: Method; brain: BrainKind; n: number; generations: number;
  /** Stops at the first generation where half the swarm walks. */
  untilHalfWalks: boolean;
  /** Also scores the champion on every other floor and with an 8-bit brain, and lets it learn on. */
  floors: boolean;
  /** What the creatures live under, or nothing for a world without limits. */
  limits?: Limits;
}
const group = (body: Body, method: Method, brain: BrainKind, over: Partial<Group> = {}): Group => {
  const g = { body, method, brain, n: BOARD.n as number, generations: BOARD.generations as number, untilHalfWalks: false, floors: false, ...over };
  return { id: [body.id, method, brain, g.n].join('_'), ...g };
};
export const GROUPS: readonly Group[] = [
  ...drawn.map((b) => group(b, 'es', 'network', { floors: true })),
  ...drawn.flatMap((b) => [group(b, 'ars', 'one-layer'), group(b, 'random', 'network'), group(b, 'es', 'one-layer'), group(b, 'es', 'no-metronome')]),
  ...drawn.filter((b) => (BOARD.sizedOn as readonly string[]).includes(b.id)).flatMap((b) => BOARD.sizes.map((size) => group(b, 'es', 'network', { ...size, untilHalfWalks: true }))),
];
export const SEEDS: readonly number[] = Array.from({ length: BOARD.seeds }, (_, i) => BOARD.firstSeed + i);

/** What one run left behind. Each is a line of `board/records/<group>.jsonl`. */
export interface BoardRecord {
  v: number; spec: string; group: string; seed: number;
  /** One value a generation: the champion's score, the middle of the swarm, and the share that walked. */
  champion: number[]; median: number[]; walking: number[];
  reached: number | null;
  /** The champion that the run ended with, alone on the flat: its score, and the share of its points held by the world's speed limit. */
  last: { score: number; clamped: number };
  /** The same champion's score with its brain in 8 bits. */
  eight?: number;
  /** For each other floor: the same champion's score there, then its score after each generation of learning on. */
  floors?: Record<string, number[]>;
  /** A fingerprint of the numbers above and of the last brain's bits. Two machines that agree on it agreed on every step. */
  hash: string;
  /** Where it was made and how long it took. Neither is part of the fingerprint. */
  node: string; on: string; seconds: number;
}
