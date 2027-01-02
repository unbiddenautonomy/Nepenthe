import assert from 'node:assert/strict';
import test from 'node:test';
import { describe, diff, isSame, make, plays, type Home } from '../ask/change.ts';
import { History } from '../ask/history.ts';
import { ASKED_VOICES, DIALS, type Move, type Target, type Way } from '../ask/moves.ts';
import { readLink, writeLink } from '../core/link.ts';
import { PLAYERS } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { asWritten, CONTROLS, place, rangeOf, stands, type Version } from '../core/version.ts';
import { surprise } from '../room/ideas.ts';
import { house } from '../styles/house.ts';

const homeOf = (number: number): Home => { const { tempo, flavour } = trackOf(number, house); return { own: tempo, flavour }; };
const start = (number = 3) => new History(asWritten(number), 'Where you came in', homeOf), move = (target: Target, way: Way, size: Move['size'] = 'plain'): Move => ({ target, way, size, sure: 1 });
const ask = (past: History, ...moves: Move[]) => { const o = past.see(moves, ''); past.do(o); return o; }, at = (past: History, c: (typeof CONTROLS)[number]) => stands(past.version, c, past.home.own);

test('a slider moved twice is one step, and two sliders are two', () => {
  const past = start();
  for (const n of [10, 20, 30]) past.push(place(past.version, { bright: n }, past.home.own), 'bright');
  past.push(place(past.version, { space: 30 }, past.home.own), 'space');
  assert.deepEqual(past.steps.map((s) => s.text), ['Where you came in', 'Brighter', 'Deeper']);
  past.push(place(past.version, { space: 0 }, past.home.own), 'space');
  assert.equal(past.steps.length, 2, 'a slider put back where it was is no step at all');
});
test('any step can be gone back to, and a change made there lets go of the ones after it', () => {
  const past = start();
  ask(past, move('bright', 'down')); ask(past, move('hats', 'off')); ask(past, move('bass', 'up'));
  const last = past.version;
  past.go(1); assert.equal(at(past, 'hats'), 70); assert.equal(at(past, 'bright'), -50);
  past.go(3); assert.equal(past.version, last);
  past.go(1); ask(past, move('space', 'up')); assert.equal(past.steps.length, 3);
});
test('a voice comes back at the volume it had', () => {
  const past = start();
  ask(past, move('bass', 'up')); const loud = at(past, 'bass'); ask(past, move('bass', 'off')); ask(past, move('space', 'up')); ask(past, move('bass', 'on'));
  assert.equal(at(past, 'bass'), loud);
});
test('one part of an answer is taken back and the others stay', () => {
  const past = start(), { changes } = ask(past, move('bright', 'down'), move('hats', 'off'), move('chordsSound', 'three'), move('bassRoll', 'do'));
  past.undoOne(changes[0]!); past.undoOne(changes[2]!);
  assert.equal(at(past, 'bright'), 0); assert.equal(at(past, 'hats'), 0); assert.equal(past.version.lineup.rolls.bass, 1); assert.deepEqual(past.version.lineup.sounds, {});
});
test('a pinned part, and one that is to be kept, stay when the others are rolled', () => {
  const past = start();
  past.pins.add('bass');
  ask(past, move('allRoll', 'do'), move('chordsRoll', 'keep'));
  const { rolls } = past.version.lineup;
  assert.ok(!rolls.bass && !rolls.chords && rolls.kick === 1 && rolls.tune === 1);
  assert.ok(past.pins.has('chords')); ask(past, move('bassRoll', 'do')); assert.equal(past.version.lineup.rolls.bass, 1, 'asked for by name, it is rolled all the same');
});
test('short answers are about the last change', () => {
  const past = start(), say = (words: string, ...moves: Move[]) => { const o = past.see(moves, words); past.do(o); return o; };
  say('another bassline', move('bassRoll', 'do')); say('another one', move('new', 'do')); assert.equal(past.version.lineup.rolls.bass, 2); assert.equal(past.version.number, 3);
  say('too loud'); assert.equal(at(past, 'bass'), 45); say('a bit louder'); assert.equal(at(past, 'bass'), 53);
  say('organ chords', move('chordsSound', 'three')); say('too quiet'); assert.equal(at(past, 'chords'), 86);
  assert.ok(start().see([move('more', 'do')], 'more').lost, 'nothing has been changed yet');
});
test('whatever is asked, in any order, every control stays in its range and the link brings all of it back', () => {
  let n = 1;
  const any = <T>(list: readonly T[]): T => { n = (n * 48271) % 2147483647; return list[n % list.length]!; }, sizes = ['little', 'plain', 'lots'] as const;
  for (let run = 0; run < 300; run++) {
    const past = start(run * 977);
    for (let i = 0; i < 8; i++) {
      const moves = Array.from({ length: 1 + (i % 3) }, () => any([() => move(any(DIALS), any(['up', 'down']), any(sizes)), () => move(any(ASKED_VOICES), any(['up', 'down', 'off', 'on', 'only']), any(sizes)), () => move(any(['bassSound', 'chordsSound', 'tuneSound']), any(['one', 'two', 'three', 'other'])), () => move(any(['allRoll', 'beatRoll', 'tuneRoll', 'handsRoll']), 'do'), () => move(any(['more', 'less', 'flip', 'reset']), 'do', any(sizes))])());
      ask(past, ...moves);
      const { version, home } = past;
      for (const c of CONTROLS) { const [low, high] = rangeOf(c), v = stands(version, c, home.own); assert.ok(v >= low && v <= high && Number.isInteger(v), `${c} at ${v}`); }
      const { style: _, side: __, ...back } = readLink(writeLink({ style: 'h', side: 1, ...version }))!;
      assert.ok(isSame(diff(version, back as Version, home)), writeLink({ style: 'h', side: 1, ...version }));
      assert.ok(past.steps.every((s) => s.text), 'every step says what it was');
    }
  }
});
test('hand drums join a track that has none when they are asked for, and nobody is changed who is not there', () => {
  const number = Array.from({ length: 50 }, (_, i) => i).find((i) => !homeOf(i).flavour.hands)!, home = homeOf(number), v = asWritten(number);
  assert.deepEqual(make([move('hands', 'down')], v, home).missing, ['hands']);
  const { version, changes } = make([move('hands', 'up')], v, home); assert.ok(plays(version, home, 'hands')); assert.equal(changes[0]!.text, 'Hand drums join in');
  assert.deepEqual(make([move('yours', 'up')], v, home).missing, ['yours']);
  assert.ok(!make([move('allRoll', 'do')], v, home).version.lineup.rolls.hands);
});
test('every surprise changes the track, and says so in a sentence', () => {
  for (let number = 0; number < 300; number += 7) { const home = homeOf(number); let v = asWritten(number); for (let i = 0; i < 6; i++) { const { to, say } = surprise(v, trackOf(number, house), home, i); assert.ok(describe(v, to, home).length > 0 && /^[A-Z].*\.$/.test(say), say); v = to; } }
  assert.ok(PLAYERS.length === 7);
});
