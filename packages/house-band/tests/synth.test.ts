import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness, truePeak } from '../../../tools/band/loudness.ts';
import { numberFrom } from '../../../tools/band/print.ts';
import { hertz } from '../core/maths.ts';
import { trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';
import { Band, renderBars } from '../synth/band.ts';
import { Bass } from '../synth/bass.ts';
import { clockOf } from '../synth/clock.ts';
import { makeKit } from '../synth/drums.ts';
import type { Stereo } from '../synth/parts.ts';
import { makeTune } from '../synth/tune.ts';
import { wavFile } from '../synth/wav.ts';

const RATE = 44100, KIT = makeKit(RATE), STOP_ONE = numberFrom('H-MB8C'), DROP = 48;
const empty = (seconds: number): Stereo => ({ left: new Float32Array(Math.round(seconds * RATE)), right: new Float32Array(Math.round(seconds * RATE)) });
const power = (x: Float32Array, from: number, to: number) => { let sum = 0; for (let i = from; i < to; i++) sum += x[i]! * x[i]!; return sum / (to - from); };

test('bar 1,000 starts within one sample of where arithmetic puts it, at every tempo from 75 to 170', () => {
  for (const rate of [44100, 48000]) for (let tempo = 75; tempo <= 170; tempo++) {
    const clock = clockOf(tempo, 55, rate);
    assert.ok(Math.abs(clock.bar(1000) - (1000 * 240 * rate) / tempo) <= 1);
    assert.equal(clock.step(16), Math.round((240 * rate) / tempo));
  }
  const swung = clockOf(120, 58, 48000);
  assert.deepEqual([0, 1, 2, 3, 4].map(swung.step), [0, 6960, 12000, 18960, 24000]);
});

test('every flavour plays at the right loudness, never too high, and the same every time', () => {
  for (const { name } of house.flavours) {
    const track = trackOf(STOP_ONE, house, name), all = renderBars(track, RATE, DROP, 4, { kit: KIT }), loud = loudness(all, RATE), peak = truePeak(all);
    assert.ok(all.left.every(Number.isFinite) && all.right.every(Number.isFinite), name);
    // A drop sits a little over the -14 that a whole side is mixed to.
    assert.ok(loud > -15 && loud < -11, `${name} is at ${loud.toFixed(1)} LUFS`);
    assert.ok(peak < -1, `${name} peaks at ${peak.toFixed(1)} dB`);
    // A browser asks for 128 samples at a time and a file for all of them at once. Both get the same sound.
    const live = new Band(track, RATE, { from: DROP, bars: 4, kit: KIT }), left = new Float32Array(128), right = new Float32Array(128);
    for (let at = 0; at + 128 <= RATE * 3; at += 128) {
      live.render(left, right);
      for (let i = 0; i < 128; i++) if (left[i] !== all.left[at + i] || right[i] !== all.right[at + i]) assert.fail(`${name} differs at sample ${at + i}`);
    }
  }
});

test('a silenced player is silent, and the others dip under the kick', () => {
  const track = trackOf(STOP_ONE, house, 'Wide'), rate = RATE, chords = renderBars(track, rate, DROP, 2, { kit: KIT, only: ['chords'] }), beat = clockOf(track.tempo, track.swing, rate).step(4);
  // Just after the second kick, against just before the third.
  const under = power(chords.left, beat + 400, beat + 2400), clear = power(chords.left, 2 * beat - 3000, 2 * beat - 1000);
  assert.ok(10 * Math.log10(clear / under) > 6, `the dip is ${(10 * Math.log10(clear / under)).toFixed(1)} dB`);
  assert.ok(renderBars(track, rate, DROP, 1, { kit: KIT, only: ['hands'] }).left.every((x) => x === 0));
});

/** The frequency near `f` that a sound holds most of. */
function pitch(x: Float32Array, f: number): number {
  let best = 0, most = 0;
  for (let cents = -60; cents <= 60; cents += 2) {
    const w = (2 * Math.PI * f * 2 ** (cents / 1200)) / RATE;
    let re = 0, im = 0;
    for (let i = 0; i < x.length; i++) { const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length); re += x[i]! * window * Math.cos(w * i); im += x[i]! * window * Math.sin(w * i); }
    if (re * re + im * im > most) { most = re * re + im * im; best = cents; }
  }
  return best;
}
test('the instruments are in tune', () => {
  for (const patch of ['voice', 'soft square', 'plucked string'] as const) for (const key of [60, 69, 81]) {
    const tune = makeTune(patch, RATE, 0.5), out = empty(1);
    tune.start(key, 0.8, RATE, false);
    tune.render(out, 0, RATE);
    const off = pitch(out.left.subarray(RATE * 0.25), hertz(patch === 'voice' ? key - 12 : key));
    assert.ok(Math.abs(off) <= 8, `${patch} plays key ${key} ${off} cents out`);
  }
  for (const patch of ['round', 'gliding', 'rolling'] as const) {
    const bass = new Bass(patch, RATE, 0.5), out = empty(1);
    bass.start(40, 0.9, RATE);
    bass.render(out, 0, RATE);
    const off = pitch(out.left.subarray(0, RATE * 0.5), hertz(40));
    assert.ok(Math.abs(off) <= 8, `${patch} bass is ${off} cents out`);
  }
});

test('drum hits start and end at nothing, and a sound file says what it holds', () => {
  for (const [sound, versions] of Object.entries(KIT)) for (const { left, right } of versions) for (const side of [left, right]) {
    assert.ok(side.every(Number.isFinite) && Math.abs(side[0]!) < 0.05 && Math.abs(side.at(-1)!) < 0.001, sound);
    assert.ok(side.some((x) => Math.abs(x) > 0.1) && side.every((x) => Math.abs(x) < 1.6), sound);
  }
  const file = wavFile({ left: Float32Array.of(0, 0.5, -0.5, 2), right: Float32Array.of(0, 0, 0, -2) }, 44100), view = new DataView(file.buffer);
  assert.equal(file.length, 44 + 16);
  assert.equal(new TextDecoder().decode(file.subarray(0, 4)) + new TextDecoder().decode(file.subarray(8, 12)), 'RIFFWAVE');
  assert.deepEqual([view.getUint16(22, true), view.getUint32(24, true), view.getUint32(40, true)], [2, 44100, 16]);
  assert.ok(Math.abs(view.getInt16(48, true) - 16384) < 3 && view.getInt16(56, true) === 32767 && view.getInt16(58, true) === -32768);
});
