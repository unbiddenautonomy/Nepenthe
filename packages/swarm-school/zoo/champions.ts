/** Trained house creatures. `tools/swarm/champion.ts` writes them, and each is kept as the link that a visitor would share. */
import { unpackBrain } from '../core/brain.ts';
import { readLink } from '../core/link.ts';
import type { Racer } from '../core/race.ts';
import stored from './champions.json' with { type: 'json' };

export interface Champion {
  /** The world it was trained in, how, and how far it walks in one episode: as trained, and with its brain in 8 bits. */
  spec: string; n: number; generations: number; seed: number; lengths: number; lengthsIn8Bits: number;
  link: string;
}
export const champions: Readonly<Record<string, Champion>> = stored;

export function houseRacer(id: string, name: string): Racer {
  const read = readLink(champions[id]!.link);
  if (!read.ok || !read.shared.brain) throw new Error(`The stored ${name} cannot be read.`);
  const { points, springs, brain } = read.shared;
  return { body: { v: 1, id, name, points, springs }, kind: brain.kind, brain: unpackBrain(brain) };
}
