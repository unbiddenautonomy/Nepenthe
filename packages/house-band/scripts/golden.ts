/**
 * The golden tracks: twenty catalogue numbers and the fingerprint of every note in their first two sides.
 * `--write` records them again. Until the site is public that goes in the same commit as the change to the
 * composer. Afterwards a change here also needs a new EDITION in core/link.ts, or shared links would break.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { compose } from '../core/composer.ts';
import { hash } from '../core/dice.ts';
import { hex, notesHash } from '../core/hash-notes.ts';
import { EDITION, trackName, TRACKS } from '../core/link.ts';
import { trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';

/** Which twenty. The sound check in golden-sound.ts takes the same ones. */
export const GOLDEN: readonly number[] = Array.from({ length: 20 }, (_, i) => hash('golden', i) % TRACKS);
const FILE = new URL('../golden/notes.json', import.meta.url), BARS = 128;
export interface Golden { edition: number; tracks: Record<string, string> }
export function goldenNotes(): Golden {
  const tracks: Record<string, string> = {};
  for (const number of GOLDEN) {
    const track = trackOf(number, house);
    let h = 0;
    for (let bar = 0; bar < BARS; bar++) h = notesHash(compose(track, bar).notes, h);
    tracks[trackName('h', number)] = hex(h);
  }
  return { edition: EDITION, tracks };
}
export const recorded = (): Golden => JSON.parse(readFileSync(FILE, 'utf8')) as Golden;

if (import.meta.main) {
  const now = goldenNotes();
  if (process.argv.includes('--write')) { writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`); console.log('Recorded the notes of twenty tracks.'); }
  else {
    const before = recorded().tracks, changed = Object.keys(now.tracks).filter((t) => now.tracks[t] !== before[t]);
    console.log(changed.length ? `The notes changed in ${changed.join(', ')}.` : 'All twenty tracks have the notes they were recorded with.');
    process.exit(changed.length ? 1 : 0);
  }
}
