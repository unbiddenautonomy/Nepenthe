import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TICKERS } from '@nepenthe/market-core';
import { judge, openHead, type HeadFile } from '../reader/head.ts';
import { MODEL } from '../reader/model.ts';
import { namedRoom, nearestRoom, unnamed } from '../reader/rooms.ts';
import { noveltyByWords, noveltyOf } from '../reader/novelty.ts';
import { nearest, type NeighbourLines } from '../reader/why.ts';
import { readWords } from '../reader/words.ts';
import { readSet, training } from '../tools/data.ts';
import { TEMPLATES } from '../wire/templates.ts';

const json = <T>(name: string) => JSON.parse(readFileSync(new URL(`../reader/${name}`, import.meta.url), 'utf8')) as T;
const head = json<HeadFile>('head.json'), bench = json<{ model: string; revision: string; trained_on: number }>('bench.json'), lines = json<NeighbourLines>('neighbours.json');
const file = new Int8Array(readFileSync(new URL('../reader/neighbours.bin', import.meta.url)));

test('the head and its numbers were made with the model the site ships', () => {
  for (const f of [head, bench]) assert.deepEqual([f.model, f.revision], [MODEL.name, MODEL.revision], 'the model changed: run train-reader, then eval-reader');
  assert.equal(head.dtype, MODEL.dtype);
});

test('the neighbours are the training set as it stands', () => {
  assert.deepEqual(lines, training().map((e) => [e.text, e.ticker, e.label]), 'the training set changed: run train-reader, then eval-reader');
  assert.equal(file.length, lines.length * MODEL.size);
});

test('the sets have their sizes, share no headline and fit the press', () => {
  const sets = [training(), readSet('plain'), readSet('hard')], all = sets.flat();
  assert.deepEqual(sets.map((s) => s.length), [1500, 240, 60]);
  assert.equal(new Set(all.map((e) => e.text.toLowerCase())).size, all.length);
  assert.ok(all.every((e) => e.text.length <= 80));
});

test('a line is matched to its room by name, then by what belongs there', () => {
  for (const [text, want] of [
    ['Club full past midnight', 'CLUB'], ['the DJ has gone home', 'CLUB'], ['The chef likes the Club', 'CLUB'], ["Restaurant's flat bread", 'REST'], ['Drone deck closed', 'DECK'],
    ['Everyone in the lift is happy', '*'], ['Tesla recalls everything', null], ['clubs and spades', null], ['', null],
  ] as const) assert.equal(namedRoom(text), want, text);
});

test('the word list reads plain news, flips after not, and shrugs at the rest', () => {
  assert.ok(readWords('Club wins an award').score > 0);
  assert.ok(readWords('Club closed after a flood').score < 0);
  assert.ok(readWords('The Club is not closed').score > 0);
  assert.equal(readWords('Club moves a table').score, 0);
  assert.deepEqual(readWords('Tesla recalls everything').ticker, null);
  for (const text of ['', '💥💥💥', 'not not not', 'a'.repeat(80)]) { const v = readWords(text); assert.ok(Math.abs(v.score) <= 100 && v.confidence >= 0 && v.confidence <= 100); }
});

test('the trained head turns a vector into a verdict the market will take', () => {
  const h = openHead(head), at = lines.findIndex(([t]) => t === 'Club wins best small venue');
  const vector = Float32Array.from(file.subarray(at * MODEL.size, (at + 1) * MODEL.size), (x) => x * 0.35 / 127), v = judge('Club wins best small venue', vector, h);
  assert.equal(v.ticker, 'CLUB');
  assert.ok(v.score > 50 && v.score <= 100 && Number.isInteger(v.score) && Number.isInteger(v.confidence));
  assert.equal(nearest(vector, file, lines, 1)[0]!.text, 'Club wins best small venue');
  for (const { id } of TICKERS) assert.equal(nearestRoom(h.rooms[id], h.rooms), id);
  assert.equal(nearestRoom(new Float32Array(MODEL.size), h.rooms), null);
});

test('the room is taken out before the model reads', () => assert.equal(unnamed("The Club's chef likes the Drone deck"), "it's chef likes it"));

test('a repeat is stale and other news is fresh', () => {
  assert.equal(noveltyByWords('Club full past midnight', ['Club full past midnight!']), 0);
  assert.equal(noveltyByWords('Club loses its licence', ['Restaurant wins a star']), 100);
  assert.equal(noveltyByWords('Club loses its licence', []), 100);
  assert.equal(noveltyOf([1, 0], [[1, 0]]), 0);
  assert.equal(noveltyOf([1, 0], [[0, 1]]), 100);
  assert.equal(noveltyOf([1, 0], []), 100);
});

test('every sample line names its room', () => {
  for (const t of TEMPLATES) assert.equal(namedRoom(t.text), t.ticker, t.text);
});
