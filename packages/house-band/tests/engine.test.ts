import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness } from '../../../tools/band/loudness.ts';
import { DEALT, nextNumber, readNumber, trackName } from '../core/link.ts';
import { trackOf } from '../core/track.ts';
import { Easing, Gaps, Steps } from '../engine/watch.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { clockOf } from '../synth/clock.ts';
import { makeKit } from '../synth/drums.ts';

test('every sixteenth note is reported once, in order, for a thousand bars', () => {
  for (const [tempo, rate] of [[120, 48000], [123, 44100], [125, 48000]] as const) {
    const clock = clockOf(tempo, 56, rate), steps = new Steps(clock), end = clock.bar(1000);
    let count = 0;
    for (let until = 128; until < end + 128; until += 128) steps.before(until, (bar, step, at) => {
      if (bar * 16 + step !== count++ || at < until - 128 || at >= until || at !== clock.bar(bar) + clock.step(step)) assert.fail(`bar ${bar} step ${step} came at ${at}`);
    });
    assert.ok(count >= 16000 && count <= 16001, `${count} steps`);
  }
});

test('after a thousand bars of playing, the kick still sounds where the clock says', () => {
  // A low rate makes this quick, and the band plays by the same clock at any rate. Bar 1,025 opens a side with the kick.
  const rate = 6000, track = trackOf(0, house), start = clockOf(track.tempo, track.swing, rate).bar(1024), size = 1024;
  const kick = (band: Band, before: number) => { const left = new Float32Array(before + size), right = new Float32Array(before + size); band.render(left, right); return left.subarray(before).findIndex((x) => Math.abs(x) > 0.01); };
  const long = new Band(track, rate, { only: ['kick'] }), one = new Float32Array(start - size);
  long.render(one, new Float32Array(start - size));
  const onset = kick(long, size);
  assert.ok(onset >= 0);
  assert.equal(onset, kick(new Band(track, rate, { from: 1024, only: ['kick'] }), 0));
});

test('a gap in the sound is counted once, and a burst, a drifting clock or a phone call is not', () => {
  const play = (gaps: Gaps, seconds: number, wall: (t: number) => number) => { for (let t = 0; t < seconds * 1000; t += 128 / 48) gaps.note(Math.floor(wall(t)), t); };
  const smooth = new Gaps(); play(smooth, 60, (t) => Math.ceil(t / 40) * 40 + t * 0.0001);
  assert.equal(smooth.late, 0);
  const broken = new Gaps(); play(broken, 60, (t) => t + (t > 20000 ? 30 : 0) + (t > 40000 ? 12 : 0));
  assert.equal(broken.late, 2);
  const call = new Gaps(); play(call, 60, (t) => t + (t > 30000 ? 45000 : 0));
  assert.equal(call.late, 0);
});

test('a struggling device is eased in two steps, and a busy moment is let pass', () => {
  const easing = new Easing(), judge = (load: number, late = 0, times = 1) => { let level = 0; for (let i = 0; i < times; i++) level = easing.judge(load, late); return level; };
  assert.equal(judge(0.2, 0, 20), 0);
  assert.equal(judge(0.9), 0);
  assert.equal(judge(0.3), 0);
  assert.equal(judge(0.9, 0, 2), 1);
  assert.equal(judge(0.9, 0, 6), 1, 'it waits to see whether that helped');
  assert.equal(judge(0.9, 0, 2), 2);
  assert.equal(new Easing().judge(0.1, 1), 1);
});

test('an eased band plays as loud as before', () => {
  const rate = 24000, kit = makeKit(rate);
  for (const { name } of house.flavours) {
    const [full, eased] = [0, 2].map((by) => { const band = new Band(trackOf(12345, house, name), rate, { from: 24, kit }), n = rate * 8, sound = { left: new Float32Array(n), right: new Float32Array(n) }; band.ease(by); band.render(sound.left, sound.right); return loudness(sound, rate); });
    assert.ok(Math.abs(full! - eased!) < 0.5, `${name} goes from ${full!.toFixed(1)} to ${eased!.toFixed(1)}`);
  }
});

test('New track passes through every number that may be dealt, and never one that is kept back', () => {
  const seen = new Uint8Array(DEALT);
  let n = 9;
  for (let i = 0; i < DEALT; i++) { n = nextNumber(n); if (n >= DEALT || seen[n]) assert.fail(`${trackName('h', n)} came up again after ${i}`); seen[n] = 1; }
  assert.equal(n, 9);
  assert.ok(nextNumber(DEALT + 5) < DEALT);
});

test('a track name can be typed the way people type', () => {
  for (const text of ['H-7K3F', 'h7k3f', ' 7k3f ', 'h 7K3F', '7-K3F']) assert.equal(trackName('h', readNumber(text)!), 'H-7K3F', text);
  assert.equal(trackName('h', readNumber('h-oil1')!), 'H-0111');
  assert.equal(trackName('h', readNumber('hhhh')!), 'H-HHHH');
  for (const text of ['', '7k3', '7k3fx', 'uuuu', 'h-7k3!']) assert.equal(readNumber(text), null, text);
});
