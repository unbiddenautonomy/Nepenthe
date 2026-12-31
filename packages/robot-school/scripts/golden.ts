/**
 * The golden episodes: twelve tables pushed about by set moves, and the exact bits of where they ended. They hold the
 * table's arithmetic still. `--write` records them again, and refuses while the spec is unchanged, because a recording
 * names the spec it was made with and would then claim to match a table that has moved.
 *
 * And one word for twenty episodes of each method with the weights that ship. `--write` records those again whenever
 * a weights file changes. The big tables and the puzzles have a word for each method too.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { play } from '../core/episode.ts';
import { planner } from '../core/planner.ts';
import { Policy, readWeights } from '../core/policy.ts';
import { drive } from '../core/feast/planner.ts';
import { FeastPolicy, readFeast } from '../core/feast/policy.ts';
import { bigWord, type Driver } from '../core/feast/run.ts';
import { sameEpisodes, sameWord } from '../core/same.ts';
import { start } from '../core/layout.ts';
import { LESSONS, METHODS, SPEC, TABLE_HASH, type Method } from '../core/spec.ts';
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

const WORDS = new URL('../golden/policies.json', import.meta.url);
export const recordedWords = (): Record<Method, string> => JSON.parse(readFileSync(WORDS, 'utf8')) as Record<Method, string>;
export const shipped = (method: Exclude<Method, 'planner'>): Policy => new Policy(readWeights(readFileSync(new URL(`../public/weights/${method}.rsw`, import.meta.url))));
export const words = (): Record<Method, string> => Object.fromEntries(METHODS.map((method) => { const actor = method === 'planner' ? planner : shipped(method); return [method, sameWord(sameEpisodes(method).map((e) => play(e, actor)))]; })) as Record<Method, string>;
/** Who plays the big tables, with the weights that ship. */
export const shippedBig = (method: Method): Driver => (method === 'planner' ? drive : new FeastPolicy(readFeast(readFileSync(new URL(`../public/weights/feast-${method}.rsw`, import.meta.url)))));
const BIG = new URL('../golden/big.json', import.meta.url);
export const recordedBig = (): Record<Method, string> => JSON.parse(readFileSync(BIG, 'utf8')) as Record<Method, string>;
export async function bigWords(): Promise<Record<Method, string>> { const all = {} as Record<Method, string>; for (const m of METHODS) all[m] = await bigWord(shippedBig(m)); return all; }

if (import.meta.main) {
  const now = goldenEpisodes();
  let before: Golden | null = null;
  try { before = recorded(); } catch { /* The first time. */ }
  const other = now.episodes.filter((e, i) => e.ended !== before?.episodes[i]?.ended).map((e) => `${e.lesson}${e.layout}`);
  if (!process.argv.includes('--write')) {
    const then = recordedWords(), here = words();
    other.push(...METHODS.filter((m) => then[m] !== here[m]));
    const thenBig = recordedBig(), hereBig = await bigWords(); other.push(...METHODS.filter((m) => thenBig[m] !== hereBig[m]).map((m) => `${m} on big tables`));
    console.log(other.length ? `These episodes end somewhere else: ${other.join(', ')}.` : 'Every golden episode ends where it was recorded, to the bit.');
    process.exit(other.length ? 1 : 0);
  }
  if (before && other.length && before.spec === now.spec) { console.error('The episodes changed and the spec did not. Raise `edition` in core/spec.ts first.'); process.exit(1); }
  writeFileSync(FILE, `${JSON.stringify(now, null, 1)}\n`);
  writeFileSync(WORDS, `${JSON.stringify(words(), null, 1)}\n`);
  writeFileSync(BIG, `${JSON.stringify(await bigWords(), null, 1)}\n`);
  console.log('Recorded twelve golden episodes, twenty for each method, and nine more for each on big tables and puzzles.');
}
