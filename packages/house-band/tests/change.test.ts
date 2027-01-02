/** What the band does when the visitor changes who plays, on what, and which part, while it is playing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness, truePeak } from '../../../tools/band/loudness.ts';
import { AS_WRITTEN, type Feel } from '../core/feel.ts';
import { AS_CAST, CHANGERS, SOUNDS, type Lineup } from '../core/lineup.ts';
import { trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { clockOf } from '../synth/clock.ts';
import { makeKit } from '../synth/drums.ts';

const RATE = 24000, KIT = makeKit(RATE), NUMBER = 12345, DROP = 48;
const lineup = (l: Partial<Lineup>): Lineup => ({ ...AS_CAST, ...l });
const play = (band: Band, n: number) => { const s = { left: new Float32Array(n), right: new Float32Array(n) }; band.render(s.left, s.right); return s; };
const jump = (x: Float32Array) => x.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1]!)) : most), 0);
const same = (a: Float32Array, b: Float32Array) => a.every((x, i) => x === b[i]);

test('any instruments together play within 1.6 of the loudness the track was mixed to, and never too high', () => {
  for (const { name } of house.flavours) {
    const hear = (l: Lineup) => play(new Band(trackOf(NUMBER, house, name), RATE, { from: DROP, kit: KIT, lineup: l }), RATE * 4), own = loudness(hear(AS_CAST), RATE);
    // Each instrument beside its neighbour in the next list, which meets every pair once.
    for (let i = 0; i < 9; i++) {
      const sounds = { bass: SOUNDS.bass[i % 3]!, chords: SOUNDS.chords[Math.floor(i / 3)]!, tune: SOUNDS.tune[(i + Math.floor(i / 3)) % 3]! }, s = hear(lineup({ sounds, hands: true })), by = loudness(s, RATE) - own;
      assert.ok(Math.abs(by) < 1.6 && truePeak(s) < -1, `${name} with ${Object.values(sounds).join(', ')} is ${by.toFixed(1)} louder`);
    }
  }
});

test('a new instrument comes in at the bar line without a click, and a new part too', () => {
  const track = trackOf(NUMBER, house, 'Warm'), bar = clockOf(track.tempo, track.swing, RATE).bar(1);
  for (const only of CHANGERS) for (const to of [lineup({ rolls: { [only]: 1 } }), ...SOUNDS[only].filter((s) => s !== track.flavour[only]).map((s) => lineup({ sounds: { [only]: s } }))]) {
    const make = () => new Band(track, RATE, { from: DROP, kit: KIT, only: [only] }), plain = make(), moved = make(), fresh = new Band(track, RATE, { from: DROP + 1, kit: KIT, only: [only], lineup: to });
    play(plain, bar >> 1); play(moved, bar >> 1); moved.lineup = to;
    const rest = bar - (bar >> 1);
    assert.ok(same(play(plain, rest).left, play(moved, rest).left), `${only} changes before the bar line`);
    const own = play(plain, bar).left, now = play(moved, bar).left, whole = play(fresh, bar).left;
    assert.ok(!same(own, now), `${only} does not change`);
    assert.ok(jump(now) <= Math.max(jump(own), jump(whole)) * 1.25, `${only} clicks: ${jump(now)} against ${jump(own)} and ${jump(whole)}`);
  }
});

test('a change can also be heard at once, and the next bar is the same as ever', () => {
  const track = trackOf(NUMBER, house, 'Warm'), clock = clockOf(track.tempo, track.swing, RATE), bar = clock.bar(1), at = clock.step(6) - 50, to = lineup({ sounds: { chords: 'wide saws' }, rolls: { bass: 2, tune: 1 } });
  const plain = new Band(track, RATE, { from: 32, kit: KIT }), moved = new Band(track, RATE, { from: 32, kit: KIT });
  play(plain, at); play(moved, at); moved.lineup = to; moved.again();
  const own = play(plain, bar - at).left, now = play(moved, bar - at).left, from = 50 + Math.round(RATE * 0.05);
  // The held chord of the break is taken up on the new instrument, and not at the next bar.
  assert.ok(!same(own.subarray(from, from + 2000), now.subarray(from, from + 2000)) && Math.max(...now.subarray(from).map(Math.abs)) > 0.03);
  assert.ok(jump(now) <= jump(own) * 2);
  play(moved, 128);
  assert.deepEqual(moved.now.notes, new Band(track, RATE, { from: 33, kit: KIT, lineup: to }).now.notes);
  // Asking again with nothing changed is not heard.
  const a = new Band(track, RATE, { from: DROP, kit: KIT }), b = new Band(track, RATE, { from: DROP, kit: KIT });
  play(a, at); play(b, at); b.again();
  assert.ok(same(play(a, bar).left, play(b, bar).left));
});

test('the pump deepens the dip under the kick, and takes it away', () => {
  const dip = (pump: number) => {
    const track = trackOf(NUMBER, house, 'Wide'), beat = clockOf(track.tempo, track.swing, RATE).step(4), feel: Feel = { ...AS_WRITTEN, pump }, { left } = play(new Band(track, RATE, { from: DROP, kit: KIT, only: ['chords'], feel }), beat * 8);
    const power = (from: number, to: number) => { let sum = 0; for (let b = 1; b < 7; b++) for (let i = from; i < to; i++) sum += left[b * beat + i]! ** 2; return sum / (to - from); };
    return 10 * Math.log10(power(beat - 1600, beat - 300) / power(300, 1600));
  };
  const all = [-1, 0, 1].map(dip);
  assert.ok(all[1]! > all[0]! + 4 && all[2]! > all[1]! + 1.5, all.map((d) => d.toFixed(1)).join(' '));
});
