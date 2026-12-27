import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { ACTIONS, ASKED_VOICES, DIALS } from '../ask/moves.ts';
import { facts, loadReader, requests } from '../scripts/ask.ts';

const reader = loadReader(new URL('../ask/model/band.bin', import.meta.url));

test('the page says the same about the model as the test does now', () => {
  assert.deepEqual(facts(reader), JSON.parse(readFileSync(new URL('../ask/model/facts.json', import.meta.url), 'utf8')));
});
test('the model beats the keyword list by fifteen points on requests it never saw, and is under 2 MB', () => {
  const { requests: all, right, list } = facts(reader) as { requests: number; right: number; list: number };
  assert.ok((right - list) / all >= 0.15, `${right} against ${list} of ${all}`);
  assert.ok(statSync(new URL('../ask/model/band.bin', import.meta.url)).size < 2e6);
});
test('no request in a test is in both files, or is one the model learnt from', () => {
  const plain = (t: string) => t.toLowerCase().match(/[a-z\d]+/g)?.join(' '), held = new Set(requests('held-back').map((r) => plain(r.text)));
  assert.equal(held.size, requests('held-back').length);
  assert.ok(requests('tuning').every((r) => !held.has(plain(r.text))));
});
test('whatever is typed, the answer is only moves a visitor can make by hand', () => {
  const known = new Set<string>([...DIALS, ...ASKED_VOICES, ...ACTIONS]);
  for (const text of ['', '   ', '?', '🎷🎷', 'ज़ोर से', 'a'.repeat(120), '9'.repeat(120), '<b>bass</b> up', 'tempo 9000', 'x '.repeat(60)]) {
    const { moves, guesses } = reader.read(text);
    for (const m of [...moves, ...guesses]) { assert.ok(known.has(m.target), text); assert.ok(m.sure > 0 && m.sure <= 1, text); if (m.way === 'to') assert.ok(m.to! >= 40 && m.to! <= 250, text); }
  }
});
