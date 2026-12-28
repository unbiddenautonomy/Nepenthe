/**
 * The golden scores: twelve random creatures, each walked for one episode, and the exact bits of where they ended.
 * They hold the world's arithmetic still. `--write` records them again, and refuses while the spec is unchanged,
 * because recorded runs name the spec they were made with and would then claim to match a world that has moved.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { frameOf } from '../core/body.ts';
import { brainSize, BRAINS } from '../core/brain.ts';
import { FLOORS, groundOf } from '../core/ground.ts';
import { f32 } from '../core/maths.ts';
import { fingerprint, noise } from '../core/rng.ts';
import { marksAt, rest, runnerFor, score, stateSize } from '../core/sim.ts';
import { SPEC, specText } from '../core/spec.ts';
import { randomBody } from './random-body.ts';

export interface Golden { spec: string; scores: { body: string; brain: string; floor: string; score: number; ended: string }[] }
const FILE = new URL('../golden/scores.json', import.meta.url);
export const recorded = (): Golden => JSON.parse(readFileSync(FILE, 'utf8')) as Golden;

export function goldenScores(): Golden {
  const scores = Array.from({ length: 12 }, (_, i) => {
    const body = randomBody(100 + i), frame = frameOf(body), brain = BRAINS[i % BRAINS.length]!, floor = { kind: FLOORS[i % FLOORS.length]!, degrees: i % 2 ? 6 : -6 };
    const numbers = Float32Array.from({ length: brainSize(brain, frame) }, (_, j) => f32(noise(i, 1, 1, j) * 0.5)), state = new Float32Array(stateSize(frame, 1));
    rest(frame, state, 0);
    runnerFor(frame, groundOf(floor), brain)(numbers, state, 0, 0, SPEC.world.episode);
    return { body: body.id, brain, floor: floor.kind, score: score(frame, state, 0), ended: fingerprint(state.subarray(0, marksAt(frame))) };
  });
  return { spec: fingerprint(specText()), scores };
}

if (import.meta.main) {
  const now = goldenScores();
  let before: Golden | null = null;
  try { before = recorded(); } catch { /* The first time. */ }
  const moved = now.scores.filter((s, i) => s.ended !== before?.scores[i]?.ended).map((s) => s.body);
  if (!process.argv.includes('--write')) {
    console.log(moved.length ? `The scores changed for ${moved.join(', ')}.` : 'All twelve creatures end where they were recorded, to the bit.');
    process.exit(moved.length ? 1 : 0);
  }
  if (before && moved.length && before.spec === now.spec) { console.error('The scores changed and the spec did not. Raise `edition` in core/spec.ts first.'); process.exit(1); }
  writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
  console.log('Recorded twelve golden scores.');
}
