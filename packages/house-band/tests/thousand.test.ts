/** The checks that every track has to pass, on 1,000 catalogue numbers of ten minutes each, shared between processor cores. */
import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { test } from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { compose, laneKey, type Bar } from '../core/composer.ts';
import { hash } from '../core/dice.ts';
import { notesHash } from '../core/hash-notes.ts';
import { belongs, isMajorFifth } from '../core/harmony.ts';
import { LANES, TRACKS } from '../core/link.ts';
import { trackOf, type Track } from '../core/track.ts';
import { house } from '../styles/house.ts';

const COUNT = 1000, BARS = 320, STRETCH = 16;
interface Found { tracks: number; flavours: string[]; raised: string[] }
const where = (t: Track, b: Bar) => `${t.number} ${t.flavour.name} bar ${b.bar + 1}`;

function checkBar(t: Track, b: Bar, lanes: ReadonlySet<number>): boolean {
  const kicks = new Set(b.notes.filter((n) => n.sound === 'kick').map((n) => n.step)), seen = new Set<string>(), stacks = new Map<number, number[]>();
  let raised = false;
  for (const n of b.notes) {
    const id = `${n.sound} ${n.step} ${n.key}`;
    if (!(Number.isInteger(n.loud) && n.loud >= 1 && n.loud <= 127 && n.step >= 0 && n.step < 16 && n.length >= 1)) assert.fail(`${where(t, b)}: ${id} has a bad number`);
    if (seen.has(id)) assert.fail(`${where(t, b)} plays ${id} twice`);
    seen.add(id);
    if (n.player === 'bass') {
      if (kicks.has(n.step)) assert.fail(`${where(t, b)}: the bass is on the kick at ${n.step}`);
      if (n.why !== 'step' && !belongs(t.key, b.chord, n.key)) assert.fail(`${where(t, b)}: ${n.key} is not in ${b.chord.name}`);
    }
    if (n.player === 'chords' && !(belongs(t.key, b.chord, n.key) && n.key >= 53 && n.key <= 76)) assert.fail(`${where(t, b)}: ${n.key} in ${b.chord.name}`);
    if (n.sound === 'stab') stacks.set(n.step, [...(stacks.get(n.step) ?? []), n.key]);
    if (n.player === 'tune' && !lanes.has(n.key)) {
      if (!(isMajorFifth(t.key, b.chord.degree) && lanes.has(n.key - 1))) assert.fail(`${where(t, b)}: ${n.key} is on no lane`);
      raised = true;
    }
  }
  for (const s of stacks.values()) if (s.length !== 4 || s[1]! - s[0]! < 2) assert.fail(`${where(t, b)}: ${s.join(' ')} is muddy`);
  return raised;
}
function checkTracks(from: number, to: number): Found {
  const flavours = new Set<string>(), raised = new Set<string>();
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
  return { tracks: to - from, flavours: [...flavours], raised: [...raised] };
}

if (!isMainThread) { const { from, to } = workerData as { from: number; to: number }; parentPort!.postMessage(checkTracks(from, to)); }
else test('1,000 tracks: every note is where it should be, and no long stretch repeats in ten minutes', async () => {
  const cores = availableParallelism();
  const found = await Promise.all(Array.from({ length: cores }, (_, i) => new Promise<Found>((done, failed) => {
    new Worker(new URL(import.meta.url), { workerData: { from: Math.floor((COUNT * i) / cores), to: Math.floor((COUNT * (i + 1)) / cores) } }).once('message', done).once('error', failed);
  })));
  assert.equal(found.reduce((n, f) => n + f.tracks, 0), COUNT);
  assert.deepEqual([...new Set(found.flatMap((f) => f.flavours))].sort(), ['Rolling', 'Warm', 'Wide']);
  assert.deepEqual([...new Set(found.flatMap((f) => f.raised))].sort(), ['Rolling', 'Wide'], 'the raised seventh is heard where the fifth chord is major');
});
