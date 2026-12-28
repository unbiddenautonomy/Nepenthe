/** What the room says to the site, that the site's own file on the room names the same things, and the setting beside the page. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { readSetting } from '../room/setting.ts';
import { closest, CONTROLS, ID, SIGNALS } from '../room/site.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the site’s file on the room lists the same signals and controls', () => {
  const file = parse(read('../../../rooms/graded-forecast.yaml')) as Record<string, unknown>;
  assert.deepEqual([file['id'], file['signals'], file['controls'], file['entry']], [ID, [...SIGNALS], [...CONTROLS], `/play/${ID}/`]);
});

test('the closest forecaster is one that said something, and with no reading there is none', () => {
  assert.equal(closest({ temp: 20, said: { ai: 21, physics: 19.5, best: 22 } }), 'physics');
  assert.equal(closest({ temp: 20, said: { ai: 21, physics: null, best: 20.9 } }), 'best');
  assert.equal(closest({ temp: 20, said: { ai: null, physics: null, best: null } }), null);
  assert.equal(closest({ temp: null, said: { ai: 21, physics: 19.5, best: 22 } }), null);
});

test('the setting beside the page is the usual one, and a damaged one changes nothing', () => {
  const usual = { level: 'live', crowd: true, judge: 'airport', hide: true };
  assert.deepEqual(readSetting(JSON.parse(read('../public/setting.json'))), usual);
  for (const broken of [null, 7, [], { v: 2, level: 'recorded' }, { v: 1, level: 'off', bets: 3, open_on_truth: 'me', hide_until_bet: 'no' }]) assert.deepEqual(readSetting(broken), usual);
});

test('a recorded room sends no bets, whatever else is set', () => {
  assert.deepEqual(readSetting({ v: 1, level: 'recorded', bets: 'on', open_on_truth: 'analysis', hide_until_bet: false }), { level: 'recorded', crowd: false, judge: 'analysis', hide: false });
  assert.equal(readSetting({ v: 1, level: 'live', bets: 'off' }).crowd, false);
});
