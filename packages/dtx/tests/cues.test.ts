import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOURS, openDay, RULESET, tradingDay } from '@nepenthe/market-core';
import type { CueAbout, World } from '../src/contract/feed.ts';
import { groupsOf, loudest, movedOf, movesOf, pushesOn, sizeOf } from '../src/desk/cues.ts';
import { ALL_WORDS, wordsOf } from '../src/market/wire.ts';
import { SimFeed } from '../src/market/feed.ts';
import { trading, windowOn } from './help.ts';

const oil: CueAbout = { id: 'crude', name: 'Brent', what: 'Crude oil', rises: '', unit: 'dollars', digits: 2, usual: { by: 0.02, plain: false }, lifts: ['ONGC'], hurts: ['INDIGO'] };
const money: CueAbout = { ...oil, id: 'flows', unit: 'crore', digits: 0, usual: { by: 2000, plain: true }, lifts: ['ITC'], hurts: [] }, yields: CueAbout = { ...oil, id: 'rates', unit: 'percent', usual: { by: 0.005, plain: false }, lifts: [], hurts: ['SBIN'] };

test('a cause reads in percent, an interest rate in points and money in crore, each against what is usual of it', () => {
  const up = movedOf(oil, { id: 'crude', previousClose: 80, open: 82, last: 84 });
  assert.deepEqual([up.all.toFixed(2), up.night.toFixed(2), up.day.toFixed(2), up.usual.toFixed(2)], ['5.00', '2.50', '2.44', '2.50']);
  const rate = movedOf(yields, { id: 'rates', previousClose: 7.2, open: 7.23, last: 7.164 });
  assert.deepEqual([rate.all.toFixed(3), rate.night.toFixed(3), rate.usual.toFixed(1)], ['-0.036', '0.030', '-1.0']);
  const flow = movedOf(money, { id: 'flows', previousClose: 0, open: 0, last: -3000 });
  assert.deepEqual([flow.all, flow.night, flow.usual], [-3000, 0, -1.5]);
  assert.equal(loudest([up, rate, flow]), up);
  assert.equal(loudest([]), undefined);
  // A rate that falls lifts the lenders it hurts when it rises.
  assert.deepEqual(['SBIN', 'INDIGO', 'ITC', 'TCS'].map((id) => pushesOn(id, [up, rate, flow]).map((x) => x.way)), [[1], [-1], [-1], []]);
  assert.deepEqual([0.1, -0.5, 1, 2, -3.4].map(sizeOf), ['hardly moved', 'a small move', 'about a usual day', 'twice a usual day', '3 times a usual day']);
});

test('the seven causes reach a window no finer than they are shown, and only when they change', async () => {
  const desk = trading('causes'), { feed, controls, sent } = await windowOn(desk), heard: World[] = [], stop = feed.onWorld((w) => heard.push(w));
  assert.equal(feed.about.cues.length, 7);
  assert.deepEqual(feed.about.cues.find((c) => c.id === 'rates')!.hurts, ['HDFCBANK'], 'only names of this market are spoken of');
  for (const c of feed.world().cues) { const { digits } = feed.about.cues.find((x) => x.id === c.id)!; for (const n of [c.last, c.open, c.previousClose]) assert.equal(n, Number(n.toFixed(digits))); }
  controls!.speed(0); controls!.step(1800);
  assert.equal(heard.length, 1);
  assert.deepEqual(heard[0], feed.world());
  const before = sent.length; controls!.speed(0);
  assert.ok(sent.slice(before).every((m) => m.kind !== 'frame' || !m.world));
  assert.equal(movesOf(feed.about.cues, feed.world()).length, 7);
  stop();
});

test('results are told beside what was expected, on the wire and in the list, and are grouped by when they are told', () => {
  // The first session of the month in which a company tells its numbers while the exchange is open.
  for (let date = '2026-10-30', n = 0; n < 25; n++) {
    date = tradingDay(date, 1);
    const m = openDay({ ruleset: RULESET, seed: 'tells', date, wire: 'normal' }), due = m.view.results().find((r) => r.when === 'today');
    if (!due) continue;
    const feed = new SimFeed(m, 'tells'), mine = () => feed.world().results.find((r) => r.instrument === due.ticker)!;
    assert.equal(mine().actual, undefined);
    assert.ok(!feed.about.due.some((d) => d.what === 'results'), 'nobody knows the hour beforehand');
    m.step(HOURS.closes);
    const line = m.view.headlines(0).find((h) => h.kind === 'result' && h.ticker === due.ticker)!, says = wordsOf(line, 0), { actual, expected } = mine();
    assert.ok(says.startsWith(`{${due.ticker}} results: profit `) && says.includes(`${Math.abs(actual!.growth).toFixed(1)}%`) && says.includes(`against ${expected.margin.toFixed(1)}%`), says);
    assert.equal(groupsOf(feed.world().results)[0]!.when, 'today');
    return;
  }
  assert.fail('nobody told anything all month');
});

test('no line of the wire names a sum of money', () => { assert.ok(ALL_WORDS.every((w) => !/₹|\d rupee|crore|lakh/i.test(w))); });
