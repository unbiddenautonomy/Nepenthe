/**
 * Measures how loud a stretch of a track is, in every flavour, and then each player alone.
 *   node tools/band/measure.ts H-7K3F [first bar] [how many]
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { compose } from '../../packages/house-band/core/composer.ts';
import { PLAYERS, type Player } from '../../packages/house-band/core/style.ts';
import { trackOf } from '../../packages/house-band/core/track.ts';
import { house } from '../../packages/house-band/styles/house.ts';
import { renderBars } from '../../packages/house-band/synth/band.ts';
import { makeKit } from '../../packages/house-band/synth/drums.ts';
import { loudness, truePeak } from './loudness.ts';
import { numberFrom } from './print.ts';

interface Task { name: string; flavour: string; from: number; bars: number; only?: Player }
interface Result { task: Task; loud: number; peak: number; share: number }
const RATE = 44100;
function measure(task: Task): Result {
  const track = trackOf(numberFrom(task.name), house, task.flavour), kit = makeKit(RATE), began = performance.now();
  const sound = renderBars(track, RATE, task.from, task.bars, { kit, ...(task.only && { only: [task.only] }) }), took = (performance.now() - began) / 1000;
  return { task, loud: loudness(sound, RATE), peak: truePeak(sound), share: took / (sound.left.length / RATE) };
}

if (!isMainThread) parentPort!.on('message', (task: Task) => parentPort!.postMessage(measure(task)));
else if (import.meta.main) {
  const [name = 'H-7K3F', first = '25', count = '32'] = process.argv.slice(2), from = Number(first) - 1, bars = Number(count), tasks: Task[] = [], results: Result[] = [];
  for (const { name: flavour } of house.flavours) {
    const track = trackOf(numberFrom(name), house, flavour), played = new Set<Player>();
    for (let b = 0; b < bars; b++) for (const n of compose(track, from + b).notes) played.add(n.player);
    tasks.push({ name, flavour, from, bars }, ...PLAYERS.filter((p) => played.has(p)).map((only) => ({ name, flavour, from, bars, only })));
  }
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise<void>((done, failed) => {
    const worker = new Worker(new URL(import.meta.url)), next = () => { const task = tasks.shift(); if (task) worker.postMessage(task); else { void worker.terminate(); done(); } };
    worker.on('message', (r: Result) => { results.push(r); next(); }).on('error', failed);
    next();
  })));
  for (const { name: flavour } of house.flavours) {
    const mine = results.filter((r) => r.task.flavour === flavour), all = mine.find((r) => !r.task.only)!;
    console.log(`${flavour.padEnd(8)} ${all.loud.toFixed(1)} LUFS  peak ${all.peak.toFixed(1)} dB  ${(all.share * 100).toFixed(1)}% of a processor core`);
    console.log(`         ${PLAYERS.flatMap((p) => mine.filter((r) => r.task.only === p).map((r) => `${p} ${r.loud.toFixed(1)}`)).join('  ')}`);
  }
}
