import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compose, explain, type Bar } from '../core/composer.ts';
import { between, chance, hash, pick } from '../core/dice.ts';
import { AS_WRITTEN, FEELS, type Feel } from '../core/feel.ts';
import { AS_CAST, CHANGERS, dress, SOUNDS, type Changer, type Lineup } from '../core/lineup.ts';
import { LANES, TRACKS } from '../core/link.ts';
import { PLAYERS, type Player } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { randomCard } from '../scripts/fit.ts';
import { house } from '../styles/house.ts';
import { checkBar } from './bar.ts';

const NUMBERS = Array.from({ length: 60 }, (_, i) => hash('lineup', i) % TRACKS), feel = (f: Partial<Feel>): Feel => ({ ...AS_WRITTEN, ...f });
const of = (b: Bar, ...players: Player[]) => b.notes.filter((n) => players.includes(n.player)), others = (p: Player) => PLAYERS.filter((x) => x !== p);

test('whatever a visitor asks for at once, every bar keeps the rules', () => {
  for (let i = 0; i < 1500; i++) {
    const sounds = Object.fromEntries(CHANGERS.filter((p) => chance(i, p) < 0.5).map((p) => [p, pick<string>(SOUNDS[p], i, p, 'sound')])) as Lineup['sounds'];
    const rolls = Object.fromEntries(PLAYERS.filter((p) => chance(i, p, 'rolled') < 0.6).map((p) => [p, between([1, 127], i, p, 'roll')]));
    const t = dress(trackOf(hash('any', i) % TRACKS, house), { sounds, hands: i % 2 === 0, rolls }), f = Object.fromEntries(FEELS.map((d) => [d, between([-20, 20], i, d) / 20])) as unknown as Feel;
    const lanes = new Set(Array.from({ length: LANES }, (_, l) => laneKey(t, l))), card = i % 3 ? null : randomCard(i);
    for (let bar = i % 2; bar < 64; bar += 2) {
      const b = compose(t, bar, card, f);
      // The visitor's own notes may fall anywhere, and the chord is chosen to fit them.
      checkBar(t, card ? { ...b, notes: b.notes.filter((n) => n.why !== 'yours' && n.sound !== 'stab') } : b, lanes);
      if (card) { const steps = new Set(b.notes.filter((n) => n.why === 'yours').map((n) => n.step)); assert.ok(of(b, 'bass').every((n) => !steps.has(n.step)), `${i}: the bass plays on a hole`); }
      for (const n of b.notes) assert.match(explain(t, b, n), /^[A-Z][a-z]+\. ./);
    }
  }
});

test('another instrument changes its own player and nobody else, and the same one changes nothing', () => {
  for (const number of NUMBERS) for (const p of CHANGERS) for (const sound of SOUNDS[p]) {
    const t = trackOf(number, house), now = dress(t, { ...AS_CAST, sounds: { [p]: sound } });
    assert.equal(now.flavour[p], sound);
    if (sound === t.flavour[p]) { assert.equal(now, t); continue; }
    for (let bar = 0; bar < 64; bar += 3) assert.deepEqual(of(compose(now, bar), ...others(p)), of(compose(t, bar), ...others(p)));
  }
});
test('hand drums can join any track, and leave everybody else alone', () => {
  for (const number of NUMBERS) {
    const t = trackOf(number, house), now = dress(t, { ...AS_CAST, hands: true });
    for (let bar = 0; bar < 64; bar++) assert.deepEqual(of(compose(now, bar), ...others('hands')), of(compose(t, bar), ...others('hands')));
    assert.ok(of(compose(now, 9), 'hands').length);
  }
});

test('a calmer part plays less, a busier one more, and everybody else plays the same', () => {
  const counts: Record<Changer, number[]> = { bass: [], chords: [], tune: [] };
  for (const p of CHANGERS) for (const [at, amount] of [-1, -0.5, 0, 0.5, 1].entries()) {
    counts[p][at] = 0;
    for (const number of NUMBERS) for (let bar = 0; bar < 64; bar++) {
      const t = trackOf(number, house), b = compose(t, bar, null, feel({ [`${p}Busy`]: amount })), own = compose(t, bar);
      assert.deepEqual(of(b, ...others(p)), of(own, ...others(p)));
      // Nobody falls silent for being calm.
      assert.equal(of(b, p).length > 0, of(own, p).length > 0);
      counts[p][at]! += of(b, p).filter((n) => n.sound !== 'pad').length;
    }
  }
  for (const p of CHANGERS) { const all = counts[p], note = `${p}: ${all.map((n) => Math.round((n / all[2]!) * 100)).join(' ')}`; console.log(note); for (let i = 1; i < all.length; i++) assert.ok(all[i]! > all[i - 1]! * 1.06, note); }
});
