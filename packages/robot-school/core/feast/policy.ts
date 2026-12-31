/** The learned policies for the big tables. The network and the three ways to train it are the small table's (`core/policy.ts`), with more to see. */
import { Net, readWeights, type View, type Weights } from '../policy.ts';
import { fingerprint } from '../rng.ts';
import { SPEC } from '../spec.ts';
import { fromNet, INPUTS, look, observe, SEEN } from './observe.ts';
import { FEAST } from './spec.ts';
import type { Table } from './world.ts';

/** Names the rules of the big table and the policy's frame, which a weights file was made for. */
export const FEAST_HASH: string = fingerprint(JSON.stringify([SPEC, FEAST, INPUTS]));
export const BIG: View<Table> = {
  spec: FEAST_HASH, inputs: INPUTS, seen: SEEN, blocks: SPEC.policy.blocks,
  see(before, now, into) { const seen = look(now); observe(before, now, into, 0, seen); return (written, to, at) => fromNet(now, written, to, at, seen.way); },
};
export const readFeast = (file: Uint8Array): Weights => readWeights(file, BIG);
export class FeastPolicy extends Net<Table> { constructor(weights: Weights, most: number = SPEC.policy.candidates) { super(BIG, weights, most); } }
