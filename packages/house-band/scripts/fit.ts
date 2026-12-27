/**
 * Punches 1,000 random cards, one on each of 1,000 tracks, and measures how well the band fits around them: the share
 * of the holes on a beat that are notes of the chord the band chose. `--write` records it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { compose } from '../core/composer.ts';
import { chance, hash, pick } from '../core/dice.ts';
import { belongs } from '../core/harmony.ts';
import { DEALT, LANES, STEPS, type Card, type Hole } from '../core/link.ts';
import { trackOf } from '../core/track.ts';
import { FIVE, laneKey } from '../core/tune.ts';
import { house } from '../styles/house.ts';

const FILE = new URL('../golden/fit.json', import.meta.url);
export const CARDS = 1000, WANTED = 0.9;
/**
 * A card punched blindly, which is harder to fit than a tune. Mostly two bars, from one hole a bar to five, mostly on
 * eighth notes. A third of the cards use all 14 lanes and the rest the ten that show at first.
 */
export function randomCard(i: number): Card {
  const bars = pick([1, 2, 2, 2, 4, 8] as const, 'card', i, 'bars'), all = chance('card', i, 'lanes') < 1 / 3, many = Math.round(bars * (1 + 4 * chance('card', i, 'many'))), holes = new Map<string, Hole>();
  for (let n = 0; n < many; n++) {
    const fine = chance('card', i, n, 'fine') < 0.2, step = fine ? hash('card', i, n, 'step') % (bars * STEPS) : 2 * (hash('card', i, n, 'step') % (bars * STEPS / 2)), lane = all ? hash('card', i, n, 'lane') % LANES : pick(FIVE, 'card', i, n, 'lane');
    holes.set(`${step} ${lane}`, { step, lane, length: chance('card', i, n, 'long') < 0.2 ? 4 : 2 });
  }
  return { bars, holes: [...holes.values()] };
}
export interface Fit { cards: number; holesOnBeats: number; inTheChord: number; withoutTheBand: number }
export function measureFit(): Fit {
  let holesOnBeats = 0, fitted = 0, before = 0;
  for (let i = 0; i < CARDS; i++) {
    const track = trackOf(hash('fit', i) % DEALT, house), card = randomCard(i), from = 16;
    for (let b = 0; b < Math.max(4, card.bars); b++) {
      const bar = compose(track, from + b, card), own = compose(track, from + b);
      for (const h of card.holes) if (Math.floor(h.step / STEPS) === b % card.bars && h.step % 4 === 0) {
        holesOnBeats++;
        if (belongs(track.key, bar.chord, laneKey(track, h.lane))) fitted++;
        if (belongs(track.key, own.chord, laneKey(track, h.lane))) before++;
      }
    }
  }
  const share = (n: number) => Math.round((n / holesOnBeats) * 1000) / 1000;
  return { cards: CARDS, holesOnBeats, inTheChord: share(fitted), withoutTheBand: share(before) };
}
export const recordedFit = (): Fit => JSON.parse(readFileSync(FILE, 'utf8')) as Fit;

if (import.meta.main) {
  const fit = measureFit();
  console.log(`On ${fit.cards} random cards, ${(fit.inTheChord * 100).toFixed(1)}% of the holes on a beat are notes of the band's chord. On the track's own chords it would be ${(fit.withoutTheBand * 100).toFixed(1)}%.`);
  if (process.argv.includes('--write')) writeFileSync(FILE, `${JSON.stringify(fit)}\n`);
  process.exit(fit.inTheChord < WANTED ? 1 : 0);
}
