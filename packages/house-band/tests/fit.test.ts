import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compose, explain, type Bar } from '../core/composer.ts';
import { hash } from '../core/dice.ts';
import { belongs } from '../core/harmony.ts';
import { DEALT, STEPS, type Card, type Hole } from '../core/link.ts';
import { trackOf, type Track } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { CARDS, measureFit, randomCard, recordedFit, WANTED } from '../scripts/fit.ts';
import { house } from '../styles/house.ts';
import { Band, renderBars } from '../synth/band.ts';
import { makeKit } from '../synth/drums.ts';

const hole = (step: number, lane: number, length = 2): Hole => ({ step, lane, length });
const yours = (b: Bar) => b.notes.filter((n) => n.why === 'yours');
/** Every card's own holes in a bar, as the notes they should become. */
const punched = (t: Track, card: Card, bar: number) => card.holes.filter((h) => Math.floor(h.step / STEPS) === bar % card.bars).map((h) => `${h.step % STEPS} ${laneKey(t, h.lane)} ${h.length}`).sort();

test('on 1,000 random cards the band keeps every hole and clears a space around it', () => {
  for (let i = 0; i < CARDS; i++) {
    const t = trackOf(hash('fit', i) % DEALT, house), card = randomCard(i), where = (b: Bar) => `card ${i} on ${t.number} ${t.flavour.name}, bar ${b.bar + 1}`;
    for (let bar = 0; bar < 64; bar += 1 + (i % 3)) {
      const b = compose(t, bar, card), mine = yours(b), kicks = new Set(b.notes.filter((n) => n.sound === 'kick').map((n) => n.step)), steps = new Set(mine.map((n) => n.step));
      assert.deepEqual(mine.map((n) => `${n.step} ${n.key} ${n.length}`).sort(), punched(t, card, bar), where(b));
      for (const n of b.notes) {
        if (n.player === 'chords' && mine.some((m) => Math.abs(m.key - n.key) === 1)) assert.fail(`${where(b)}: chord note ${n.key} rubs against a hole`);
        if (n.player === 'chords' && !belongs(t.key, b.chord, n.key)) assert.fail(`${where(b)}: ${n.key} is not in ${b.chord.name}`);
        if (n.player === 'bass' && (steps.has(n.step) || kicks.has(n.step))) assert.fail(`${where(b)}: the bass is on step ${n.step}`);
        if (n.player === 'bass' && n.why !== 'step' && !belongs(t.key, b.chord, n.key)) assert.fail(`${where(b)}: the bass plays ${n.key} under ${b.chord.name}`);
        if (n.player === 'tune' && n.why !== 'yours' && mine.length) assert.fail(`${where(b)}: the band's tune plays over the visitor`);
      }
      const bass = b.notes.filter((n) => n.player === 'bass').map((n) => n.step);
      assert.equal(new Set(bass).size, bass.length, `${where(b)}: two bass notes at once`);
      if (b.section !== 'Break' && b.section !== 'Build' && bar >= 4) assert.ok(bass.length, `${where(b)} has no bass`);
    }
  }
});

test('at least nine holes in ten on a beat are notes of the chord the band chose, and the figure is the recorded one', () => {
  const fit = measureFit();
  assert.ok(fit.inTheChord >= WANTED, `${fit.inTheChord}`);
  assert.ok(fit.inTheChord > fit.withoutTheBand);
  assert.deepEqual(fit, recordedFit());
});

test('an empty card changes nothing, and a hole changes only what it has to', () => {
  const t = trackOf(9 * 1024, house, 'Warm'), empty: Card = { bars: 2, holes: [] };
  for (let bar = 0; bar < 64; bar++) assert.deepEqual(compose(t, bar, empty), compose(t, bar));
  // A note of the chord that is already there leaves the chords alone.
  const chord = compose(t, 24).chord, lane = Array.from({ length: 14 }, (_, l) => l).find((l) => belongs(t.key, chord, laneKey(t, l)))!, card: Card = { bars: 4, holes: [hole(0, lane)] };
  for (let bar = 24; bar < 32; bar++) assert.equal(compose(t, bar, card).chord.name, compose(t, bar).chord.name);
  const drums = (b: Bar) => b.notes.filter((n) => ['kick', 'clap', 'hats', 'hands'].includes(n.player));
  assert.deepEqual(drums(compose(t, 25, card)), drums(compose(t, 25)));
});

test('the band answers in the bars the visitor leaves empty, and every hole says whose it is', () => {
  const t = trackOf(77, house), card: Card = { bars: 2, holes: [hole(0, 5), hole(6, 7)] }, tune = (bar: number) => compose(t, bar, card).notes.filter((n) => n.player === 'tune');
  assert.ok(tune(16).every((n) => n.why === 'yours') && tune(17).length && tune(17).every((n) => n.why === 'reply' || n.why === 'roll'));
  for (let bar = 0; bar < 64; bar++) { const b = compose(t, bar, card); for (const n of b.notes) assert.match(explain(t, b, n), /^[A-Z][a-z]+\. [^.]*[^ ]\.( |$)/); }
  assert.match(explain(t, compose(t, 16, card), yours(compose(t, 16, card))[0]!), /^Yours\. /);
  assert.equal(yours(compose(t, 32, card)).length, 2, 'the holes play through the break');
});

test('where a hole rubs against the major fifth chord, the plain one plays instead', () => {
  let seen = 0;
  for (let number = 0; number < 200; number++) {
    const t = trackOf(number, house, 'Wide'), bar = [16, 17, 18, 19].find((b) => compose(t, b).chord.raised);
    if (bar === undefined) continue;
    // The scale's own seventh step, a semitone under that chord's third.
    const b = compose(t, bar, { bars: 4, holes: [hole((bar % 4) * STEPS, 6)] });
    assert.ok(!b.chord.raised, `${number}`);
    seen++;
  }
  assert.ok(seen > 20);
});

test('a card can change while the band plays, and is heard from the next bar line', () => {
  const rate = 24000, kit = makeKit(rate), t = trackOf(3, house, 'Rolling'), card: Card = { bars: 1, holes: [hole(0, 7, 4), hole(6, 9)] }, n = 128;
  const live = new Band(t, rate, { from: 24, kit }), left = new Float32Array(n), right = new Float32Array(n), bar = Math.round((240 * rate) / t.tempo);
  while (live.played < bar / 2) live.render(left, right);
  live.card = card;
  assert.equal(yours(live.now).length, 0);
  while (live.played < bar + n) live.render(left, right);
  assert.equal(yours(live.now).length, 2);
  const mine = renderBars(t, rate, 24, 1, { kit, card, only: ['tune'] }), bandAlone = renderBars(t, rate, 0, 1, { kit, only: ['tune'] });
  assert.ok(mine.left.some((x) => Math.abs(x) > 0.02) && bandAlone.left.every((x) => x === 0));
  const tapped = new Band(t, rate, { from: 0, kit, only: ['tune'] }), sound = new Float32Array(rate / 4);
  tapped.tap(5, 2); tapped.render(sound, new Float32Array(sound.length));
  assert.ok(sound.some((x) => Math.abs(x) > 0.02), 'a tap sounds at once');
});
