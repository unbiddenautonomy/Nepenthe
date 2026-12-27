/**
 * The golden episodes: twelve tables pushed about by set moves, and the exact bits of where they ended. They hold the
 * table's arithmetic still. `--write` records them again, and refuses while the spec is unchanged, because a recording
 * names the spec it was made with and would then claim to match a table that has moved.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { start } from '../core/layout.ts';
import { LESSONS, SPEC, TABLE_HASH } from '../core/spec.ts';
import { move } from '../core/step.ts';
import { AT, fingerprintOf } from '../core/world.ts';
import { wildMoves } from './random-moves.ts';

export interface Golden { spec: string; episodes: { lesson: string; layout: number; thali: [number, number]; ended: string }[] }
const FILE = new URL('../golden/episodes.json', import.meta.url);
export const recorded = (): Golden => JSON.parse(readFileSync(FILE, 'utf8')) as Golden;

export function goldenEpisodes(): Golden {
  const episodes = Array.from({ length: 12 }, (_, i) => {
    const lesson = LESSONS[i % 4]!, world = start(lesson, i), next = wildMoves(i);
    for (let m = 0; m < SPEC.time.moves; m++) move(world, ...next(world, m));
    return { lesson, layout: i, thali: [world[AT.thali + 1]!, world[AT.thali + 2]!] as [number, number], ended: fingerprintOf(world) };
  });
  return { spec: TABLE_HASH, episodes };
}

if (import.meta.main) {
  const now = goldenEpisodes();
  let before: Golden | null = null;
  try { before = recorded(); } catch { /* The first time. */ }
  const other = now.episodes.filter((e, i) => e.ended !== before?.episodes[i]?.ended).map((e) => `${e.lesson}${e.layout}`);
  if (!process.argv.includes('--write')) {
    console.log(other.length ? `These episodes end somewhere else: ${other.join(', ')}.` : 'All twelve episodes end where they were recorded, to the bit.');
    process.exit(other.length ? 1 : 0);
  }
  if (before && other.length && before.spec === now.spec) { console.error('The episodes changed and the spec did not. Raise `edition` in core/spec.ts first.'); process.exit(1); }
  writeFileSync(FILE, `${JSON.stringify(now, null, 1)}\n`);
  console.log('Recorded twelve golden episodes.');
}
