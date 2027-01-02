/** Runs inside a browser. It plays the golden tracks there, for scripts/browsers.ts to hold against the recorded ones. */
import type { Card } from '../../core/link.ts';
import { AS_WRITTEN } from '../../core/feel.ts';
import { AS_CAST } from '../../core/lineup.ts';
import { trackHash } from '../../core/hash-notes.ts';
import { SIDE, trackOf } from '../../core/track.ts';
import type { FromThread, ToThread } from '../../engine/messages.ts';
import { Steps } from '../../engine/watch.ts';
import { house } from '../../styles/house.ts';
import { Band, renderBars } from '../../synth/band.ts';
import { Timeline } from '../../synth/clock.ts';
import { makeKit, type Kit } from '../../synth/drums.ts';
import { fileHash, wavFile } from '../../synth/wav.ts';

export interface Heard { number: number; notes: string; file: string }
const RATE = 44100;
let kit: Kit | undefined;
/** In a helper: one whole side as a sound file, the way the visitor's own file will be made. */
function whole(number: number): Heard {
  const track = trackOf(number, house);
  return { number, notes: trackHash(track), file: fileHash(wavFile(renderBars(track, RATE, 0, SIDE, { kit: kit ??= makeKit(RATE) }), RATE)) };
}

/** On the page: a few bars through the real sound thread, against the same bars from the band alone, and every report of a step against the clock. */
async function thread(number: number, bar: number, step: number, seconds: number, card: Card | null): Promise<string> {
  const context = new OfflineAudioContext(2, RATE * seconds, RATE), track = trackOf(number, house), steps: Extract<FromThread, { kind: 'step' }>[] = [];
  await context.audioWorklet.addModule('band-thread.js');
  const node = new AudioWorkletNode(context, 'house-band', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  const last = new Promise<void>((done) => { node.port.onmessage = ({ data }: MessageEvent<FromThread>) => { if (data.kind === 'step') steps.push(data); if (steps.length === wanted.length) done(); }; });
  const wanted: { bar: number; step: number; at: number }[] = [];
  const line = new Timeline(track.tempo, track.swing, RATE), late = line.at(0, step);
  new Steps(line, step).before(late + RATE * seconds, (b, s, at) => wanted.push({ bar: bar + b, step: s, at: (at - late) / RATE }));
  node.connect(context.destination);
  node.port.postMessage({ kind: 'play', style: 'h', number, bar, step, card, tempo: null, feel: AS_WRITTEN, lineup: AS_CAST } satisfies ToThread);
  // The message has to reach the sound thread before it is asked for sound.
  await new Promise((r) => setTimeout(r, 1500));
  const heard = await context.startRendering(), left = new Float32Array(RATE * seconds), right = new Float32Array(RATE * seconds);
  await Promise.race([last, new Promise((r) => setTimeout(r, 3000))]);
  new Band(track, RATE, { from: bar, step, card }).render(left, right);
  for (const [side, own] of [left, right].entries()) { const got = heard.getChannelData(side), i = own.findIndex((x, n) => x !== got[n]); if (i >= 0) return `the sound differs from sample ${i}: ${got[i]} for ${own[i]}`; }
  const wrong = wanted.findIndex((w, i) => steps[i]?.bar !== w.bar || steps[i]?.step !== w.step || Math.abs(steps[i]!.at - w.at) > 1 / RATE);
  return wrong >= 0 ? `step ${wrong} was reported as ${JSON.stringify(steps[wrong])} and should be ${JSON.stringify(wanted[wrong])}` : 'the same';
}

if (typeof document === 'undefined') self.onmessage = ({ data }: MessageEvent<number>) => (self as unknown as { postMessage(m: Heard): void }).postMessage(whole(data));
else Object.assign(window, { thread });
