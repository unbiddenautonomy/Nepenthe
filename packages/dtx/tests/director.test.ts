import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { DAY_TICKS, HOURS } from '@nepenthe/market-core';
import type { Cares, Clock } from '../src/contract/feed.ts';
import { DIRECTING, TEMPO } from '../src/market/director.ts';
import { ALL_WORDS } from '../src/market/wire.ts';
import { Ran } from '../src/desk/ran.ts';
import { Squawk, type Line } from '../src/desk/squawk.ts';
import { SimDesk } from '../src/market/desk.ts';
import { DATE, deskOf, order, SOME, trading, windowOn } from './help.ts';

const cares = (more: Partial<Cares> = {}): Cares => ({ names: ['RELIANCE'], levels: [], ...more });
const seconds = (n: number) => n * 1000;

test('the same orders give the same tape under the director, at a fixed speed, stepped and skipped', async () => {
  const run = async (drive: (d: ReturnType<typeof trading>, w: Awaited<ReturnType<typeof windowOn>>) => void) => {
    const desk = trading('any pace'), w = await windowOn(desk);
    w.controls!.care(cares());
    await w.broker.place(order({ exits: { stop: Math.round(desk.feed.quote('RELIANCE').last * 0.997 / 10) * 10 } }));
    await w.broker.place(order({ instrument: 'ITC', side: 'sell', qty: 500 }));
    for (let i = 0; desk.market.view.tick < HOURS.opens + 5000 && i < 1e5; i++) drive(desk, w);
    desk.run(HOURS.opens + 9000 - desk.market.view.tick);
    return `${desk.market.hash()} ${JSON.stringify(desk.broker.account().funds)}`;
  };
  const stepped = await run((desk) => desk.run(700));
  assert.equal(await run((desk, w) => { w.controls!.direct(); desk.pass(16); }), stepped);
  assert.equal(await run((desk, w) => { w.controls!.speed(120); desk.pass(33); }), stepped);
  assert.equal(await run((desk, w) => { w.controls!.skip(); desk.pass(16); }), stepped);
});

test('quiet stretches hurry, and an open position makes the day ordinary', async () => {
  const desk = deskOf('tempo'), { controls, feed, broker } = await windowOn(desk);
  controls!.care(cares()); controls!.direct();
  controls!.step(HOURS.opens + DIRECTING.after.open + 60);
  // Whatever moment the way here ended in is over before long.
  for (let i = 0; i < 400 && feed.clock().tempo !== 'quiet'; i++) desk.pass(200);
  assert.equal(feed.clock().tempo, 'quiet');
  assert.equal(feed.clock().speed, TEMPO.quiet);
  await broker.place(order());
  desk.pass(50);
  assert.equal(feed.clock().tempo, 'hold', 'time stands nearly still while the order fills');
  assert.equal(feed.clock().cause?.of, 'fill');
  for (let i = 0; i < 40; i++) desk.pass(1000);
  assert.ok(['normal', 'moment'].includes(feed.clock().tempo!), feed.clock().tempo);
  controls!.speed(5);
  assert.deepEqual([feed.clock().tempo, feed.clock().speed], [undefined, 5], 'a lock holds its speed, and the director stands down');
});

test('time slows for a headline on a name that is watched, and not for one on another', async () => {
  const slowed = async (names: string[]) => {
    const desk = deskOf('headlines'), { controls, feed } = await windowOn(desk), at: string[] = [];
    controls!.care(cares({ names }));
    while (desk.market.view.tick < DAY_TICKS) { desk.run(5); desk.director.look(); const { cause } = desk.director; if (cause?.of === 'headline') at.push(`${cause.id} ${cause.time}`); }
    controls!.step(1);
    return { at: [...new Set(at)], news: feed.news() };
  };
  const [one, all] = [await slowed(['RELIANCE']), await slowed(SOME)], ids = (s: string[]) => new Set(s.map((x) => x.split(' ')[0]));
  assert.ok(all.news.length > 10);
  assert.ok([...ids(one.at)].every((id) => id === 'RELIANCE'));
  assert.ok(ids(all.at).size > 1);
  for (const h of all.news) assert.ok(all.at.some((a) => a.startsWith(`${h.instrument} `) && Math.abs(Number(a.split(' ')[1]) - h.time) <= 6), `no moment for ${h.text}`);
});

test('it slows as a price nears an order and as it crosses a line, once each', async () => {
  const desk = trading('levels'), { controls, broker } = await windowOn(desk), { last } = desk.feed.quote('RELIANCE'), px = Math.round(last * 1.0015 / 10) * 10, seen: string[] = [];
  await broker.place(order({ side: 'sell', type: 'limit', price: Math.round(last * 1.003 / 10) * 10 }));
  controls!.care(cares({ levels: [{ id: 'RELIANCE', px }] }));
  let was: unknown;
  for (let i = 0; i < 3000; i++) { desk.run(5); desk.director.look(); const { cause } = desk.director; if (cause && cause !== was) seen.push(cause.of === 'level' ? `${cause.of} ${cause.way}` : cause.of); was = cause; }
  const crossed = seen.filter((s) => s.startsWith('level'));
  assert.ok(crossed.includes('level up'), seen.join());
  assert.ok(crossed.length <= 1 + 15_000 / DIRECTING.spent * 3, seen.join());
  assert.ok(seen.includes('order'), seen.join());
  assert.ok(seen.indexOf('order') < seen.indexOf('fill') || !seen.includes('fill'));
});

test('an index can be in front, with a line on it, and the day goes on', async () => {
  // Only the whole market has indices.
  const desk = new SimDesk({ seed: 'an index', date: DATE, wire: 'calm' });
  desk.run(HOURS.opens + 60);
  const { controls, feed } = await windowOn(desk), { last } = desk.feed.quote('NIFTY'), { tick } = desk.market.view, causes = new Set<string>();
  assert.ok(last > 0 && last === desk.feed.last('NIFTY'));
  controls!.care(cares({ names: ['NIFTY', 'RELIANCE'], levels: [-2, -1, 1, 2].map((n) => ({ id: 'NIFTY', px: Math.round(last * (1 + n * 0.0002)) })) }));
  controls!.speed(20);
  for (let i = 0; i < 60; i++) { desk.pass(1000); const { cause } = feed.clock(); if (cause?.of === 'level') causes.add(cause.id!); }
  assert.equal(desk.market.view.tick, tick + 1200);
  assert.deepEqual([...causes], ['NIFTY'], 'crossing a line on an index is a moment like any other');
});

test('a skip stops at the next thing that matters, and leaves the clock as it was', async () => {
  const desk = trading('skip'), { controls, feed } = await windowOn(desk), through = () => { controls!.skip(); let n = 0; const from = feed.clock().time; do { desk.pass(16); n++; } while (feed.clock().speed === TEMPO.quiet && !feed.clock().cause && n < 2000); return feed.clock().time - from; };
  controls!.care(cares({ names: SOME }));
  controls!.speed(0);
  assert.ok(through() > 0);
  assert.ok(feed.clock().cause, 'it stopped for something');
  assert.equal(feed.clock().speed, 0, 'a paused day is paused again');
  const { time } = feed.clock();
  desk.pass(seconds(2));
  assert.equal(feed.clock().time, time);
  controls!.direct();
  through();
  assert.ok(feed.clock().time > time);
  assert.equal(feed.clock().tempo, 'moment');
});

test('a ticket in hand slows the day, and a phone is never run past sixty', async () => {
  const desk = trading('hand'), { controls, feed } = await windowOn(desk);
  controls!.care(cares({ most: 60 }));
  controls!.speed(120);
  assert.equal(feed.clock().speed, 60);
  controls!.direct();
  for (let i = 0; i < 2000 && feed.clock().tempo !== 'quiet'; i++) desk.pass(100);
  assert.equal(feed.clock().speed, 60);
  controls!.care(cares({ most: 60, writing: 'RELIANCE' }));
  assert.deepEqual([feed.clock().tempo, feed.clock().cause?.of], ['moment', 'ticket']);
  controls!.care(cares({ most: 60 }));
  assert.equal(feed.clock().tempo, 'quiet');
});

test('the wire reaches a window line by line, and every name in it can be written as the feed says', async () => {
  const desk = deskOf('wire'), { controls, feed, sent } = await windowOn(desk);
  controls!.speed(0);
  while (desk.market.view.tick < DAY_TICKS) controls!.step(900);
  const all = feed.news();
  assert.deepEqual(all, desk.feed.news(0));
  assert.ok(sent.filter((m) => m.kind === 'frame' && m.news).length > 5);
  for (const h of all) assert.ok(h.instrument && h.text.includes(`{${h.instrument}}`) && !h.text.includes('{X}'), h.text);
  assert.ok(new Set(all.map((h) => h.source)).size === 3);
});

test('the wire keeps to business', () => {
  for (const text of ALL_WORDS) {
    assert.match(text, /\{X\}|^(The central bank|The budget:|Sales of |Crude oil|The rupee (gains|loses)|Metal prices|Selling runs)/);
    assert.doesNotMatch(text, /₹|\brs\b|crore|lakh|fraud|scam|raid|arrest|crime|probe|bribe|death|dead|died|injur|fire|accident|safety|health|recall|\b(mr|ms|mrs)\b/i, text);
    assert.ok(text.replace(/ It (helps|costs) .*/, '').length <= 90 && /[.]$/.test(text), text);
  }
});

const line = (key: string, of: Line['of'], time = 0): Line => ({ key, of, time, text: key });
test('the squawk says one line at a time, the weightiest first, and lets old ones go', () => {
  const s = new Squawk();
  assert.equal(s.at(0), undefined);
  s.push(line('a', 'watch'), 0); s.push(line('b', 'news'), 0); s.push(line('order 1 open', 'trade'), 0); s.push(line('order 1 filled', 'trade'), 0);
  assert.equal(s.at(0)!.key, 'order 1 filled', 'and what an order has become goes before what it was');
  assert.equal(s.at(1000)!.key, 'order 1 filled');
  assert.equal(s.at(s.next(1000)! + 1000)!.key, 'b');
  s.push(line('order 2 filled', 'trade'), 3300);
  assert.ok(s.next(3300)! < 1000, 'news gives way to a fill sooner');
  assert.equal(s.at(4300)!.key, 'order 2 filled');
  assert.equal(s.at(20_000)!.key, 'order 2 filled', 'a line that waited too long is never said');
  assert.equal(s.next(20_000), undefined);
  s.push(line('early', 'news', 100), 30_000); s.push(line('late', 'news', 5000), 30_000);
  assert.equal(s.at(30_000)!.key, 'late', 'a day that was skipped through is not read out');
});

test('no line is shown for less than its time, whatever comes', () => {
  fc.assert(fc.property(fc.array(fc.record({ of: fc.constantFrom<Line['of']>('trade', 'news', 'session', 'watch'), wait: fc.nat(4000) }), { maxLength: 30 }), (all) => {
    const s = new Squawk();
    let now = 0, on: string | undefined, since = 0;
    all.forEach(({ of, wait }, i) => {
      s.push(line(`order ${i} x`, of), now);
      for (const end = now + wait; now <= end; now += 50) { const next = s.at(now)?.key; if (next !== on) { if (on) assert.ok(now - since >= 900); on = next; since = now; } }
    });
  }));
});

test('the timeline keeps how fast the day ran and what the account was worth', () => {
  const ran = new Ran(), at = (time: number, speed: number, tempo?: Clock['tempo']) => ran.hear({ time, speed, ...(tempo ? { tempo } : {}) }, 100 + time);
  at(0, 120); at(50, 120); at(100, 5); at(130, 0); at(130, 0); at(140, 30, 'normal');
  assert.deepEqual(ran.stretches, [{ from: 0, to: 50, tempo: 'quiet' }, { from: 50, to: 130, tempo: 'moment' }, { from: 130, to: 140, tempo: 'normal' }]);
  assert.deepEqual(ran.worth, [[0, 150], [60, 200], [120, 240]]);
});

test('and nothing of what ran before the visit', () => {
  const ran = new Ran(50);
  assert.equal(ran.hear({ time: 20, speed: 60 }, 1), false);
  assert.equal(ran.hear({ time: 60, speed: 60 }, 1), true);
  assert.deepEqual(ran.stretches, [{ from: 60, to: 60, tempo: 'quiet' }]);
});
