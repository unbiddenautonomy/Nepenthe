import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, hourAt, LAST, meaning, readLayer, startOf, valueAt, wettest, widest, type Forecast } from '../core/weather.ts';

const NONE = { temperature: [], rain: [], wind: [], humidity: [], cloud: [], pressure: [], from: [] };
const forecast = (more: { physics?: object; ai?: object; wet?: (number | null)[] } = {}): Forecast => ({
  v: 1, run: '2026-12-27', steps: { physics: [0, 3, 6, 12], ai: [0, 6, 12] },
  map: { north: 38, west: 66, step: 0.25, rows: 1, columns: 2, layers: { temperature: [2, 40], rain: [10, 0], east: [4, 30], north: [4, 30] } },
  physics: { ...NONE, gust: [], ...more.physics }, ai: { ...NONE, ...more.ai }, ensemble: { low_middle_high: [[], [], []], wet: [more.wet ?? []], soaked: [], blown: [] },
});

test('hours count from 5:30 AM in India on the day of the run, and stay inside the forecast', () => {
  const f = forecast();
  assert.equal(new Date(startOf(f)).toISOString(), '2026-12-27T00:00:00.000Z');
  assert.equal(hourAt(f, Date.parse('2026-12-27T12:00:00Z')), 12);
  assert.equal(hourAt(f, Date.parse('2026-12-20T00:00:00Z')), 0);
  assert.equal(hourAt(f, Date.parse('2027-02-01T00:00:00Z')), LAST);
});

test('a value lies on the line between its two steps, however far apart they are', () => {
  const f = forecast({ physics: { temperature: [[10, 13, 16, 28]] } });
  assert.deepEqual([0, 3, 4, 9, 12].map((h) => valueAt(f, 'physics', 'temperature', 0, h)), [10, 13, 14, 22, 28]);
  assert.deepEqual(around([0, 6, 12], 12), { i: 1, share: 1 });
});

test('a missing step is never filled in: the nearer one speaks, or nobody does', () => {
  const f = forecast({ ai: { temperature: [[10, null, 20]] } });
  assert.deepEqual([1, 5, 7, 11].map((h) => valueAt(f, 'ai', 'temperature', 0, h)), [10, null, null, 20]);
  assert.equal(valueAt(f, 'ai', 'gust', 0, 3), null);
  assert.equal(valueAt(f, 'ai', 'temperature', 5, 3), null);
});

test('the wind turns the short way round', () => {
  const f = forecast({ ai: { from: [[350, 10, 180]] } });
  assert.equal(valueAt(f, 'ai', 'from', 0, 3), 0);
  assert.equal(valueAt(f, 'ai', 'from', 0, 0), 350);
});

test('rain belongs to the six hours that it falls in', () => {
  const f = forecast({ ai: { rain: [[1, 2, 3]] } });
  assert.deepEqual([0, 1, 6, 7, 12, 13, 18, 99].map((h) => valueAt(f, 'ai', 'rain', 0, h)), [1, 1, 1, 2, 2, 3, 3, 3]);
});

test('the widest gap is looked for only in the hours on show', () => {
  const f = forecast({ physics: { temperature: [[10, 10, 10, 10]] }, ai: { temperature: [[19, 12, 5]] } });
  assert.deepEqual(widest(f, 0, 0, 12), { hour: 0, ai: 19, physics: 10 });
  assert.deepEqual(widest(f, 0, 1, 12), { hour: 12, ai: 5, physics: 10 });
  assert.equal(widest(forecast(), 0, 0, 12), null);
});

test('the wettest day is one that the hours on show touch', () => {
  const f = forecast({ wet: [90, 20, null, 60, 80] });
  assert.deepEqual(wettest(f, 0, 10, 60), { hour: 12, chance: 90 });
  assert.deepEqual(wettest(f, 0, 19, 60), { hour: 36, chance: 20 });
  assert.deepEqual(wettest(f, 0, 19, 100), { hour: 84, chance: 60 });
  assert.equal(wettest(forecast(), 0, 0, 100), null);
});

test('a layer is put together from its changes, and a layer of another size is refused', () => {
  const f = forecast(), bytes = new Uint8Array(2 * 61);
  bytes.set([100, 200, 3, 250]);
  const out = readLayer(f, bytes.buffer);
  assert.deepEqual([...out.slice(0, 6)], [100, 200, 103, 194, 103, 194]);
  assert.equal(meaning(f, 'temperature')(103), 11.5);
  assert.equal(meaning(f, 'rain')(20), 4);
  assert.ok(Math.abs(meaning(f, 'east')(160) - 36) < 1e-9);
  assert.throws(() => readLayer(f, new Uint8Array(7).buffer), /not of the same day/);
});
