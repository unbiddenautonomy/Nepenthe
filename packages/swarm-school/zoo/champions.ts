/** Trained house creatures. `tools/swarm/zoo.ts` writes them, and each is kept as the link that a visitor would share. */
import type { Body } from '../core/body.ts';
import { unpackBrain } from '../core/brain.ts';
import { readLink } from '../core/link.ts';
import type { Exam } from '../core/exam.ts';
import type { Racer } from '../core/race.ts';
import stored from './champions.json' with { type: 'json' };

export interface Champion {
  /** The world it was trained in, how, and how far it walks in one test: as trained, and with its brain in 8 bits. Then what the 8-bit one came to in the exam. */
  spec: string; n: number; generations: number; seed: number; lengths: number; lengthsIn8Bits: number; exam: Exam;
  link: string;
}
export const champions: Readonly<Record<string, Champion>> = stored;

/** A house creature with the brain of its recorded lesson. */
export function houseRacer(body: Body): Racer {
  const read = readLink(champions[body.id]!.link);
  if (!read.ok || !read.shared.brain) throw new Error(`The stored ${body.name} cannot be read.`);
  return { body, kind: read.shared.brain.kind, brain: unpackBrain(read.shared.brain) };
}
