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
