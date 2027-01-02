/** The checks that every track has to pass, on 1,000 catalogue numbers of ten minutes each, shared between processor cores. */
import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { test } from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { compose, type Bar } from '../core/composer.ts';
import { hash } from '../core/dice.ts';
import { notesHash } from '../core/hash-notes.ts';
import { AS_CAST, dress } from '../core/lineup.ts';
import { LANES, TRACKS } from '../core/link.ts';
import { PLAYERS } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { house } from '../styles/house.ts';
import { checkBar, where } from './bar.ts';

const COUNT = 1000, BARS = 320, STRETCH = 16, ROLLS = 3, ROLLED_BARS = 64;
interface Found { tracks: number; flavours: string[]; raised: string[]; /** For each player, the bars it plays in and the ones a roll of its dice changed. */ rolled: Record<string, [bars: number, changed: number]> }
function checkTracks(from: number, to: number): Found {
  const flavours = new Set<string>(), raised = new Set<string>(), rolled: Found['rolled'] = Object.fromEntries(PLAYERS.map((p) => [p, [0, 0]]));
  for (let i = from; i < to; i++) {
    const t = trackOf(hash('check', i) % TRACKS, house), lanes = new Set(Array.from({ length: LANES }, (_, lane) => laneKey(t, lane))), whole: number[] = [], pitched: number[] = [];
    flavours.add(t.flavour.name);
    for (let bar = 0; bar < BARS; bar++) {
      const b = compose(t, bar);
      if (checkBar(t, b, lanes)) raised.add(t.flavour.name);
      whole.push(notesHash(b.notes));
      pitched.push(notesHash(b.notes.filter((n) => n.player === 'bass' || n.player === 'chords' || n.player === 'tune')));
    }
    // Checked for the whole band, and again without the drums, since their small changes are the easiest to miss.
    for (const bars of [whole, pitched]) for (let gap = 1; gap < BARS; gap++) for (let at = 0, run = 0; at + gap < BARS; at++) {
      run = bars[at] === bars[at + gap] ? run + 1 : 0;
      if (run === STRETCH) assert.fail(`${t.number}: the 16 bars from ${at - STRETCH + 2} come again ${gap} bars later`);
    }
  }
  for (let i = from; i < to; i++) {
    const t = trackOf(hash('check', i) % TRACKS, house), lanes = new Set(Array.from({ length: LANES }, (_, lane) => laneKey(t, lane)));
    // Hand drums join in, so that their dice is rolled on every track.
    let before = PLAYERS.map(() => dress(t, { ...AS_CAST, hands: true }));
    for (let roll = 1; roll <= ROLLS; roll++) before = before.map((was, at) => {
      const player = PLAYERS[at]!, now = dress(t, { ...AS_CAST, hands: true, rolls: { [player]: roll } }), count = rolled[player]!;
      for (let bar = 0; bar < ROLLED_BARS; bar++) {
        const a = compose(was, bar), b = compose(now, bar), only = (x: Bar, mine: boolean) => notesHash(x.notes.filter((n) => (n.player === player) === mine && (mine || player !== 'kick' || n.player !== 'bass')));
        checkBar(now, b, lanes);
        // A new part leaves the others alone. Only the bass makes way for a new kick.
        if (only(a, false) !== only(b, false)) assert.fail(`${where(now, b)}: a new part for the ${player} changed somebody else`);
        if (a.notes.some((n) => n.player === player)) { count[0]++; if (only(a, true) !== only(b, true)) count[1]++; }
      }
      return now;
    });
  }
  return { tracks: to - from, flavours: [...flavours], raised: [...raised], rolled };
}

if (!isMainThread) { const { from, to } = workerData as { from: number; to: number }; parentPort!.postMessage(checkTracks(from, to)); }
else test('1,000 tracks, and three new parts for every player on each: every note is where it should be, and no long stretch repeats in ten minutes', async () => {
  const cores = availableParallelism();
  const found = await Promise.all(Array.from({ length: cores }, (_, i) => new Promise<Found>((done, failed) => {
    new Worker(new URL(import.meta.url), { workerData: { from: Math.floor((COUNT * i) / cores), to: Math.floor((COUNT * (i + 1)) / cores) } }).once('message', done).once('error', failed);
  })));
  assert.equal(found.reduce((n, f) => n + f.tracks, 0), COUNT);
  assert.deepEqual([...new Set(found.flatMap((f) => f.flavours))].sort(), ['Rolling', 'Warm', 'Wide']);
  assert.deepEqual([...new Set(found.flatMap((f) => f.raised))].sort(), ['Rolling', 'Wide'], 'the raised seventh is heard where the fifth chord is major');
  const changed = Object.fromEntries(PLAYERS.map((p) => [p, found.reduce((n, f) => n + f.rolled[p]![1], 0) / found.reduce((n, f) => n + f.rolled[p]![0], 0)]));
  console.log(`A roll changes this share of the bars its player is heard in: ${PLAYERS.map((p) => `${p} ${Math.round(changed[p]! * 100)}%`).join(', ')}.`);
  for (const p of PLAYERS) assert.ok(changed[p]! > 0.6, `${p} ${changed[p]}`);
});
