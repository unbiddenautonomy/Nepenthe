import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPANIES, RULESET } from '@nepenthe/market-core';
import { SimDesk } from '../src/market/desk.ts';
import { Archive, FREE_WORLD } from '../src/market/record.ts';

const files = new URL('../public/ghost/', import.meta.url), reads = async (name: string): Promise<Uint8Array> => Buffer.from(JSON.parse(readFileSync(new URL(`${name}.json`, files), 'utf8')) as string, 'base64');
const archive = (await Archive.open(FREE_WORLD, reads))!;

test('the record that goes out with the page is of the world of free play, under the rules that the market runs', () => {
  assert.ok(archive, 'write it again with `npm run ghost`: it is of another world, or of other rules');
  assert.equal(archive.record.ruleset, RULESET);
  assert.ok(archive.record.dates.length >= 30);
});

test('a day opens from where the one before it closed, and its chart shows that day as it traded', () => {
  const { record } = archive, date = record.dates[31]!, before = record.dates[30]!, desk = new SimDesk({ seed: FREE_WORLD, wire: 'normal', date, closes: record.closes(date)! }, undefined, undefined, { archive });
  const midnight = (d: string): number => Date.parse(`${d}T00:00:00Z`) / 1000;
  COMPANIES.forEach(({ id }, i) => {
    const kept = record.day(before, i)!, shown = desk.feed.candles(id, '1d', midnight(before), midnight(date));
    assert.equal(desk.feed.closed(id, 1), kept.close);
    assert.deepEqual(shown.map((c) => [c.open, c.high, c.low, c.close, c.volume]), [[kept.open, kept.high, kept.low, kept.close, kept.volume]], id);
  });
});

test('what every company did before today is read from the record, and agrees with it', () => {
  const { record } = archive, date = record.dates[40]!, desk = new SimDesk({ seed: FREE_WORLD, wire: 'normal', date, closes: record.closes(date)! }, undefined, undefined, { archive }), all = desk.feed.before(), opens = Date.parse(`${date}T09:15:00Z`) / 1000;
  assert.equal(all.length, desk.feed.about.instruments.length);
  assert.equal(desk.feed.before()[7], all[7], 'it is worked out once');
  COMPANIES.forEach(({ id }, i) => {
    const b = all.find((x) => x.id === id)!, recent = record.dates.slice(20, 40).map((d) => record.day(d, i)!), thirty = record.dates.slice(10, 40).map((d) => record.day(d, i)!.volume), mean = thirty.reduce((a, v) => a + v, 0) / 30;
    assert.deepEqual(b.closes.slice(-20), recent.map((d) => d.close), id);
    assert.deepEqual(b.month, { high: Math.max(...recent.map((d) => d.high)), low: Math.min(...recent.map((d) => d.low)) }, id);
    assert.ok(b.year.high >= b.month.high && b.year.low <= b.month.low && b.closes.length === 80);
    assert.ok(b.usual.every(([time, shares], n) => !n || (time > b.usual[n - 1]![0] && shares >= b.usual[n - 1]![1])), `${id}: more is done as the day goes on`);
    assert.ok(Math.abs(b.usual.at(-1)![1] / mean - 1) < 1e-9 && b.usual[0]![0] === opens + 60, `${id}: by the end of the day it is what a usual day trades`);
    assert.ok(b.usual[3]![1] / mean > 30 / 375, `${id}: the first half hour is busier than its share of the clock`);
  });
  assert.ok(all.filter((b) => !COMPANIES.some((c) => c.id === b.id)).every((b) => !b.usual.length && b.closes.length === 80), 'nobody trades an index');
  assert.ok(all.every((b) => !b.results || b.results >= date), 'results that are out are not still to come');
});
