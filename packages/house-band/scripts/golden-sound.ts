/**
 * Renders the first side of each golden track to a sound file, about two minutes of music each, and checks three things:
 * the file is the one that was recorded, byte for byte, its loudness is within 1 of -14 LUFS, and its peaks stay under -1 dB.
 * `--write` records the files' fingerprints and measurements again, after a change that was meant.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { loudness, truePeak } from '../../../tools/band/loudness.ts';
import { trackName } from '../core/link.ts';
import { SIDE, trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';
import { renderBars } from '../synth/band.ts';
import { makeKit } from '../synth/drums.ts';
import { fileHash, wavFile } from '../synth/wav.ts';
import { GOLDEN } from './golden.ts';

const RATE = 44100, FILE = new URL('../golden/sound.json', import.meta.url), WANTED = -14, WITHIN = 1, HIGHEST = -1;
interface Heard { track: string; flavour: string; file: string; loudness: number; peak: number }
const tenth = (x: number) => Math.round(x * 10) / 10;

if (!isMainThread) {
  const kit = makeKit(RATE);
  parentPort!.on('message', (number: number) => {
    const track = trackOf(number, house), sound = renderBars(track, RATE, 0, SIDE, { kit });
    parentPort!.postMessage({ track: trackName('h', number), flavour: track.flavour.name, file: fileHash(wavFile(sound, RATE)), loudness: tenth(loudness(sound, RATE)), peak: tenth(truePeak(sound)) } satisfies Heard);
  });
} else {
  const left = [...GOLDEN], heard: Heard[] = [];
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise<void>((done, failed) => {
    const worker = new Worker(new URL(import.meta.url)), next = () => { const number = left.shift(); if (number === undefined) { void worker.terminate(); done(); } else worker.postMessage(number); };
    worker.on('message', (h: Heard) => { heard.push(h); next(); }).on('error', failed);
    next();
  })));
  heard.sort((a, b) => a.flavour.localeCompare(b.flavour) || a.track.localeCompare(b.track));
  const problems = heard.flatMap((h) => [
    ...(Math.abs(h.loudness - WANTED) > WITHIN ? [`${h.track} is at ${h.loudness} LUFS, and should be within ${WITHIN} of ${WANTED}`] : []),
    ...(h.peak > HIGHEST ? [`${h.track} peaks at ${h.peak} dB, and should stay under ${HIGHEST}`] : []),
  ]);
  for (const h of heard) console.log(`${h.track}  ${h.flavour.padEnd(8)} ${h.loudness.toFixed(1)} LUFS  peak ${h.peak.toFixed(1)} dB`);
  if (process.argv.includes('--write')) writeFileSync(FILE, `[\n${heard.map((h) => `  ${JSON.stringify(h)}`).join(',\n')}\n]\n`);
  else {
    const before = new Map((JSON.parse(readFileSync(FILE, 'utf8')) as Heard[]).map((h) => [h.track, h.file]));
    for (const h of heard) if (before.get(h.track) !== h.file) problems.push(`${h.track} no longer sounds as it was recorded`);
  }
  console.log(problems.length ? problems.join('\n') : 'All twenty sides are as they should be.');
  process.exit(problems.length ? 1 : 0);
}
