import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { plays } from '../ask/change.ts';
import { History } from '../ask/history.ts';
import { ACTIONS, ASKED_ROLLS, ASKED_SOUNDS, ASKED_VOICES, DIALS, placesOf, wordsOf, written } from '../ask/moves.ts';
import { trackOf } from '../core/track.ts';
import { asWritten } from '../core/version.ts';
import { examples } from '../room/ideas.ts';
import { facts, fits, loadReader, requests } from '../scripts/ask.ts';
import { strayed } from '../scripts/chains.ts';
import { misread, PLAIN } from '../scripts/plain.ts';
import { pointed } from '../scripts/words.ts';
import { house } from '../styles/house.ts';

const reader = loadReader(new URL('../ask/model/band.bin', import.meta.url)), held = requests('held-back');

test('the page says the same about the model as the test does now', () => {
  assert.deepEqual(facts(reader), JSON.parse(readFileSync(new URL('../ask/model/facts.json', import.meta.url), 'utf8')));
});
test('the model beats the keyword list by fifteen points on requests it never saw, and is under 2 MB', () => {
  const { requests: all, right, list } = facts(reader) as { requests: number; right: number; list: number };
  assert.ok((right - list) / all >= 0.15, `${right} against ${list} of ${all}`);
  assert.ok(statSync(new URL('../ask/model/band.bin', import.meta.url)).size < 2e6);
});
test('no request in a test is in both files, or is one the model learnt from', () => {
  const plain = (t: string) => t.toLowerCase().replace(/'/g, '').match(/[a-z\d]+/g)?.join(' ') ?? t, all = new Set(held.map((r) => plain(r.text)));
  assert.equal(all.size, held.length);
  assert.ok(requests('tuning').every((r) => !all.has(plain(r.text))));
  const learnt = new Set(readFileSync(new URL('../ask/train/sayings.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).flatMap((l) => l.slice(l.indexOf(': ') + 2).split(' | ').map(plain)));
  // The training script never learns from a test request word for word. Only short ones, such as "more", may be on its list at all.
  const on = held.filter((r) => learnt.has(plain(r.text)) && r.text.split(' ').length > 3); assert.deepEqual(on.map((r) => r.text), []);
});
test('of the first 101 requests, at least 90 have the right words underlined, or none where there is nothing to do', () => {
  const { wrong } = pointed(reader), moved = held.slice(84, 101).filter((r) => reader.read(r.text).moves.length);
  assert.ok(101 - wrong.length - moved.length >= 90, [...wrong, ...moved.map((r) => r.text)].join('; '));
});
test('it reads at least 95% of about 900 plain requests, such as “the chords are too loud”', () => { const wrong = misread(reader); assert.ok(wrong.length / PLAIN.length <= 0.05, wrong.join('; ')); });
test('the twenty chains of three requests end where a person would have the faders', () => { assert.deepEqual(strayed(reader), []); });
test('it turns down at least 85% of what it cannot do', () => {
  const no = held.slice(101, 161).filter((r) => r.right.includes('?')), right = no.filter((r) => fits(reader.read(r.text).moves, r.right)).length;
  assert.ok(no.length >= 40 && right / no.length >= 0.85, `${right} of ${no.length}`);
});
test('of the lines that ask nothing of the music, at most 15% move something', () => {
  const lines = readFileSync(new URL('../ask/data/unrelated.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')), moved = lines.filter((l) => reader.read(l).moves.length);
  assert.ok(lines.length >= 50 && moved.length / lines.length <= 0.15, `${moved.length} of ${lines.length}: ${moved.join('; ')}`);
});
test('whatever is typed, the answer is only moves a visitor can make by hand', () => {
  const known = new Set<string>([...DIALS, ...ASKED_VOICES, ...ASKED_SOUNDS, ...ASKED_ROLLS, ...ACTIONS]);
  for (const text of ['', '   ', '?', '🎷🎷', 'ज़ोर से', 'a'.repeat(120), '9'.repeat(120), '<b>bass</b> up', 'tempo 9000', 'x '.repeat(60)]) {
    const { moves, guesses } = reader.read(text);
    for (const m of [...moves, ...guesses]) { assert.ok(known.has(m.target), text); assert.ok(m.sure > 0 && m.sure <= 1, text); if (m.way === 'to') assert.ok(m.to! >= 40 && m.to! <= 250, text); }
  }
});
test('every word of a request is found again where it was typed', () => {
  for (const text of ["it's TOO bright, isn’t it?", '🎷 more bass', '128bpm!!', 'café düster']) {
    const words = wordsOf(text), places = placesOf(text);
    assert.equal(places.length, words.length, text);
    places.forEach(([from, to], i) => assert.equal(text.slice(from, to).toLowerCase().replace(/['’]/g, ''), words[i], text));
  }
});
test('every example the page offers is understood, and does something on that track', () => {
  const offered = new Set<string>();
  for (let number = 0; number < 200; number++) {
    const { tempo, flavour } = trackOf(number, house), home = { own: tempo, flavour }, past = new History(asWritten(number), '', () => home);
    assert.equal(plays(past.version, home, 'hands'), flavour.hands);
    for (const text of examples(past.version, home)) { const { changes, missing } = past.see(reader.read(text).moves, text); offered.add(text); assert.ok(changes.length && !missing.length, `${text}: ${written(reader.read(text).moves)}`); }
  }
  assert.ok(offered.size >= 8, String(offered.size));
});
