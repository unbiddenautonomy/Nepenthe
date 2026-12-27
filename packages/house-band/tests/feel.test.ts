import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness } from '../../../tools/band/loudness.ts';
import { compose, explain, type Bar } from '../core/composer.ts';
import { AS_WRITTEN, lean, type Feel } from '../core/feel.ts';
import { belongs, chordAt } from '../core/harmony.ts';
import { LANES } from '../core/link.ts';
import { trackOf } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { makeKit } from '../synth/drums.ts';

const NUMBERS = Array.from({ length: 60 }, (_, i) => i * 7919 + 13), feel = (f: Partial<Feel>): Feel => ({ ...AS_WRITTEN, ...f });
const drums = (b: Bar) => b.notes.filter((n) => ['kick', 'clap', 'hats', 'hands'].includes(n.player)), rest = (b: Bar) => b.notes.filter((n) => ['bass', 'chords', 'tune'].includes(n.player));

test('calmer and busier drums change the drums step by step, and leave the kick and everyone else alone', () => {
  for (const number of NUMBERS) {
    const t = trackOf(number, house), counts = [-1, -0.5, 0, 0.5, 1].map((d) => {
      let hits = 0;
      for (let bar = 0; bar < 64; bar++) {
        const b = compose(t, bar, null, feel({ drums: d })), own = compose(t, bar), seen = new Set(b.notes.map((n) => `${n.sound} ${n.step} ${n.key}`));
        assert.equal(seen.size, b.notes.length, `${number} bar ${bar} plays something twice`);
        assert.deepEqual(rest(b), rest(own));
        if (d > -0.5 && d < 0.5) assert.deepEqual(b, own);
        if (d >= 0) for (const n of drums(own)) assert.ok(seen.has(`${n.sound} ${n.step} 0`));
        for (const n of b.notes) assert.match(explain(t, b, n), /^[A-Z][a-z]+\. ./);
        hits += drums(b).length;
      }
      return hits;
    });
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! > counts[i - 1]! * 1.05, `${number}: ${counts.join(' ')}`);
  }
});

test('a sadder or warmer mood changes the chords, and every note still belongs', () => {
  let moved = 0;
  for (const number of NUMBERS) for (const mood of [-1, -0.4, 0.4, 1]) {
    const t = trackOf(number, house), lanes = new Set(Array.from({ length: LANES }, (_, l) => laneKey(t, l)));
    for (let bar = 16; bar < 48; bar++) {
      const b = compose(t, bar, null, feel({ mood })), own = compose(t, bar);
      if (b.chord.name !== own.chord.name) moved++;
      assert.deepEqual(drums(b), drums(own));
      for (const n of b.notes) {
        if (n.player === 'chords' || (n.player === 'bass' && n.why !== 'step')) assert.ok(belongs(t.key, b.chord, n.key), `${number} bar ${bar}: ${n.key} in ${b.chord.name}`);
        if (n.player === 'tune') assert.ok(lanes.has(n.key) || (b.chord.raised && lanes.has(n.key - 1)));
      }
    }
  }
  assert.ok(moved / (NUMBERS.length * 4 * 32) > 0.25, `${moved} bars changed`);
});

test('sad loops hold fewer major chords than warm ones, and home stays home', () => {
  for (const mode of ['minor', 'dorian'] as const) for (const loop of house.scales[mode].loops) {
    const key = { root: 0, mode, scale: house.scales[mode], major: false }, major = (l: readonly number[]) => l.filter((d) => !chordAt(key, d).name.includes('m') || chordAt(key, d).name.includes('maj')).length;
    const [sad, warm] = [lean(key, loop, -1), lean(key, loop, 1)];
    assert.ok(major(sad) === 0 && major(warm) > major(loop) - 1 && major(warm) >= 2, `${mode} ${loop.join(' ')}: ${sad.join(' ')} and ${warm.join(' ')}`);
    assert.notDeepEqual(sad, loop); assert.notDeepEqual(warm, loop);
    assert.deepEqual(lean(key, loop, 0.1), loop);
    assert.equal(sad[loop.indexOf(0)], 0); assert.equal(warm[loop.indexOf(0)], 0);
  }
});

const rate = 24000, kit = makeKit(rate);
function play(name: string, f: Partial<Feel>): { left: Float32Array; right: Float32Array } {
  const band = new Band(trackOf(12345, house, name), rate, { from: 26, kit, feel: feel(f) }), n = rate * 4, sound = { left: new Float32Array(n), right: new Float32Array(n) };
  band.render(sound.left, sound.right);
  return sound;
}
/** How much of the sound moves quickly, which is what the ear calls bright. */
const quick = ({ left }: { left: Float32Array }) => { let change = 0, all = 0; for (let i = 1; i < left.length; i++) { change += (left[i]! - left[i - 1]!) ** 2; all += left[i]! ** 2; } return change / all; };
/** What the two sides do not share, which is mostly the room and the echo. */
const wide = ({ left, right }: { left: Float32Array; right: Float32Array }) => { let apart = 0, all = 0; for (let i = 0; i < left.length; i++) { apart += (left[i]! - right[i]!) ** 2; all += left[i]! ** 2 + right[i]! ** 2; } return apart / all; };

test('dark is duller, bright is sharper, dry is narrower and deep is wider, at much the same loudness', () => {
  for (const { name } of house.flavours) {
    const own = play(name, {}), dark = play(name, { bright: -1 }), bright = play(name, { bright: 1 }), dry = play(name, { space: -1 }), deep = play(name, { space: 1 });
    assert.ok(quick(dark) < quick(own) * 0.6 && quick(bright) > quick(own) * 1.3, `${name}: ${[dark, own, bright].map((s) => quick(s).toFixed(4)).join(' ')}`);
    assert.ok(wide(dry) < wide(own) && wide(deep) > wide(own) * 1.1, `${name}: ${[dry, own, deep].map((s) => wide(s).toFixed(4)).join(' ')}`);
    for (const [what, s] of Object.entries({ dark, bright, dry, deep })) assert.ok(Math.abs(loudness(s, rate) - loudness(own, rate)) < 3.5, `${name} ${what}: ${loudness(s, rate).toFixed(1)} against ${loudness(own, rate).toFixed(1)}`);
  }
});

test('turning the brightness all the way while it plays makes no click', () => {
  const band = new Band(trackOf(12345, house, 'Wide'), rate, { from: 32, kit, only: ['chords'] }), plain = new Band(trackOf(12345, house, 'Wide'), rate, { from: 32, kit, only: ['chords'] });
  const jump = (x: Float32Array) => x.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1]!)) : most), 0), out = (b: Band) => { const l = new Float32Array(rate); b.render(l, new Float32Array(rate)); return l; };
  out(band); out(plain);
  band.feel = feel({ bright: -1, space: 1 });
  assert.ok(jump(out(band)) <= jump(out(plain)) * 1.2);
});
