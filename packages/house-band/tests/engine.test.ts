import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness } from '../../../tools/band/loudness.ts';
import { DEALT, nextNumber, readNumber, trackName } from '../core/link.ts';
import { trackOf } from '../core/track.ts';
import { Easing, Gaps, Steps } from '../engine/watch.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { clockOf, Timeline } from '../synth/clock.ts';
import { makeKit } from '../synth/drums.ts';

test('every sixteenth note is reported once, in order, for a thousand bars', () => {
  for (const [tempo, rate] of [[120, 48000], [123, 44100], [125, 48000]] as const) {
    const clock = clockOf(tempo, 56, rate), steps = new Steps(new Timeline(tempo, 56, rate)), end = clock.bar(1000);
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

test('a new tempo starts on the next beat, moves nothing before it, and is kept to the sample from there on', () => {
  const rate = 6000, track = trackOf(0, house), plain = new Timeline(track.tempo, track.swing, rate), size = 64, turned = plain.at(2, 8), asked = plain.at(2, 5);
  const band = new Band(track, rate, { only: ['kick'] }), steps = new Steps(band.line), heard: number[] = [], whole: number[] = [], out = new Float32Array(size);
  for (let i = 0; i * size < rate * 40; i++) {
    if (i === Math.ceil(asked / size)) band.tempo = 96;
    band.render(out, new Float32Array(size)); whole.push(...out);
    steps.before(band.played, (bar, step, at) => { assert.equal(heard.length, bar * 16 + step); heard.push(at); });
  }
  heard.forEach((at, i) => assert.equal(at, i < 40 ? plain.at(Math.floor(i / 16), i % 16) : at));
  assert.equal(heard[40], turned);
  // From the turn on, every beat is 60 / 96 of a second, however many bars go by.
  for (let i = 40; i < heard.length; i += 4) assert.ok(Math.abs(heard[i]! - turned - ((i - 40) / 4) * (60 / 96) * rate) <= 1, `beat ${(i - 40) / 4}`);
  const loud = (at: number) => Math.max(...whole.slice(at, at + 200).map(Math.abs)), before = (at: number) => Math.max(...whole.slice(at - 120, at - 4).map(Math.abs));
  for (const i of [36, 40, 44, 80]) assert.ok(loud(heard[i]!) > 4 * before(heard[i]!), `a kick on beat ${i / 4}`);
});

test('a volume glides without a click, reaches silence, comes back, and at its usual place changes nothing', () => {
  const rate = 24000, kit = makeKit(rate), track = trackOf(12345, house), half = rate, play = (band: Band, n: number) => { const l = new Float32Array(n); band.render(l, new Float32Array(n)); return l; };
  const jump = (x: Float32Array) => x.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1]!)) : most), 0), only = ['chords'] as const;
  const plain = new Band(track, rate, { from: 24, kit, only }), moved = new Band(track, rate, { from: 24, kit, only, mix: { chords: 1, kick: 1 } });
  assert.deepEqual(play(moved, half), play(plain, half));
  moved.mix({ chords: 0 });
  const down = play(moved, half * 4), own = play(plain, half * 4);
  assert.ok(jump(down) <= jump(own) * 1.05, `${jump(down)} against ${jump(own)}`);
  assert.ok(Math.max(...down.subarray(half * 3).map(Math.abs)) < 0.01 * Math.max(...own.subarray(half * 3).map(Math.abs)));
  moved.mix({ chords: 1 });
  assert.ok(Math.max(...play(moved, half).map(Math.abs)) > 0.3 * Math.max(...play(plain, half).map(Math.abs)));
});

test('the visitor’s notes have a volume of their own', () => {
  const rate = 24000, kit = makeKit(rate), track = trackOf(12345, house), card = { bars: 1, holes: [{ step: 0, lane: 4, length: 4 }, { step: 8, lane: 7, length: 4 }] } as const;
  const loud = (mix: object) => { const n = rate * 4, l = new Float32Array(n); new Band(track, rate, { from: 24, kit, card, only: ['tune'], mix }).render(l, new Float32Array(n)); return Math.max(...l.map(Math.abs)); };
  assert.ok(loud({ tune: 0 }) > 0.02);
  assert.equal(loud({ yours: 0, tune: 0 }), 0);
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
