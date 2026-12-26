import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compose, explain, type Bar } from '../core/composer.ts';
import { hash } from '../core/dice.ts';
import { keyName, noteName } from '../core/harmony.ts';
import { TRACKS } from '../core/link.ts';
import type { Part } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { goldenNotes, recorded } from '../scripts/golden.ts';
import { house } from '../styles/house.ts';

const NUMBERS = Array.from({ length: 50 }, (_, i) => hash('check', i) % TRACKS);

test('any bar can be asked for in any order', () => {
  const t = trackOf(NUMBERS[0]!, house), late = compose(t, 300), early = compose(t, 1);
  compose(trackOf(NUMBERS[1]!, house), 7);
  assert.deepEqual(compose(t, 300), late);
  assert.deepEqual(compose(t, 1), early);
});

const sounds: Record<Part, (b: Bar) => boolean> = {
  kick: (b) => b.notes.some((n) => n.sound === 'kick'), clap: (b) => b.notes.some((n) => n.sound === 'clap'), rim: (b) => b.notes.some((n) => n.sound === 'rim'),
  open: (b) => b.notes.some((n) => n.sound === 'open'), closed: (b) => b.notes.some((n) => n.sound === 'closed'), shaker: (b) => b.notes.some((n) => n.sound === 'shaker'),
  hands: (b) => b.notes.some((n) => n.player === 'hands'), bass: (b) => b.notes.some((n) => n.player === 'bass'), stabs: (b) => b.notes.some((n) => n.sound === 'stab'),
  pad: (b) => b.notes.some((n) => n.sound === 'pad'), tune: (b) => b.notes.some((n) => n.player === 'tune'),
};
test('the first side fills up, empties, builds and drops', () => {
  const t = trackOf(NUMBERS[3]!, house, 'Warm'), side = Array.from({ length: 64 }, (_, i) => compose(t, i)), plays = (part: Part, bar: number) => sounds[part](side[bar - 1]!);
  assert.deepEqual([1, 9, 17, 25, 33, 41, 49, 57].map((b) => side[b - 1]!.section), ['Opening', 'Groove', 'Tune', 'Full', 'Break', 'Build', 'Drop', 'Full']);
  assert.ok(plays('kick', 1) && !plays('open', 2) && plays('open', 3) && !plays('bass', 4) && plays('bass', 5));
  assert.ok(!plays('clap', 8) && plays('clap', 9) && !plays('tune', 16) && plays('tune', 17) && !plays('pad', 24) && plays('pad', 25));
  for (let b = 33; b <= 40; b++) assert.ok(!plays('kick', b) && !plays('clap', b) && !plays('bass', b) && plays('pad', b) && plays('shaker', b));
  assert.ok(!plays('tune', 34) && plays('tune', 35) && !plays('kick', 42) && plays('kick', 43));
  assert.deepEqual([41, 45, 47].map((b) => side[b - 1]!.notes.filter((n) => n.sound === 'clap').length), [4, 8, 16]);
  assert.ok(side[47]!.notes.every((n) => n.step < 8 || n.sound === 'pad'), 'the last half bar empties');
  assert.equal(side[47]!.filter[1], 1);
  for (const part of Object.keys(sounds) as Part[]) assert.ok(plays(part, 49), `${part} is in the drop`);
  assert.equal(Math.max(...side.map((b) => b.energy)), side[48]!.energy);
});
test('later sides change the order, the tune and the second loop, and keep the key, the tempo and the first loop', () => {
  for (const number of NUMBERS) {
    const t = trackOf(number, house), order = (side: number) => Array.from({ length: 8 }, (_, i) => compose(t, side * 64 + i * 8).section).join();
    for (let side = 1; side < 6; side++) {
      assert.notEqual(order(side), order(side + 1));
      assert.ok(order(side).endsWith('Wind-down') && !order(side).includes('Opening'));
    }
    const chord = (bar: number) => compose(t, bar).chord.name;
    assert.deepEqual([0, 1, 2, 3].map((i) => chord(64 + i)), [0, 1, 2, 3].map(chord));
    assert.notDeepEqual([0, 1, 2, 3].map((i) => chord(32 + i)), [0, 1, 2, 3].map(chord));
  }
});
test('names are spelt as a musician would, and every hole can say why it is there', () => {
  const key = (root: number, mode: 'minor' | 'dorian') => ({ root, mode, scale: house.scales[mode], major: true });
  const spelt = (root: number, mode: 'minor' | 'dorian') => [0, 1, 2, 3, 4, 5, 6].map((s) => noteName(key(root, mode), s)).join(' ');
  assert.equal(spelt(0, 'minor'), 'C D E♭ F G A♭ B♭');
  assert.equal(spelt(6, 'dorian'), 'F♯ G♯ A B C♯ D♯ E');
  assert.equal(spelt(10, 'minor'), 'B♭ C D♭ E♭ F G♭ A♭');
  assert.equal(noteName(key(0, 'minor'), 6, 1), 'B');
  assert.equal(noteName(key(8, 'minor'), 6, 1), 'F♯♯');
  assert.equal(keyName(key(9, 'dorian')), 'A dorian');
  for (const flavour of house.flavours) for (const number of NUMBERS.slice(0, 20)) for (let bar = 0; bar < 64; bar += 3) {
    const t = trackOf(number, house, flavour.name), b = compose(t, bar);
    for (const n of b.notes) assert.match(explain(t, b, n), /^[A-Z][a-z]+\. [^.]*[^ ]\.( |$)/);
  }
});
test('the twenty golden tracks have the notes they were recorded with', () => assert.deepEqual(goldenNotes(), recorded()));
