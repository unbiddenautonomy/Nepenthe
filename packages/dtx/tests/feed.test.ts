import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPANIES, HOURS, MINUTES, openHistory } from '@nepenthe/market-core';
import { INTERVALS, type Candle, type Update } from '../src/contract/feed.ts';
import type { Frame } from '../src/contract/messages.ts';
import { checkAll, checkFile } from '../scripts/check-rules.ts';
import { SimDesk } from '../src/market/desk.ts';
import { DATE, deskOf, order, trading, windowOn } from './help.ts';

const ALL: [number, number] = [0, Infinity], clockOf = (time: number) => new Date(time * 1000).toISOString().slice(0, 16);

/** Only data: no function, no class, nothing alive. */
function plain(x: unknown, at = 'message'): void {
  if (typeof x === 'object' && x !== null) {
    assert.ok(Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype, `${at} is not plain data`);
    for (const [k, v] of Object.entries(x)) plain(v, `${at}.${k}`);
  } else assert.ok(['string', 'number', 'boolean', 'undefined'].includes(typeof x) || x === null, `${at} is a ${typeof x}`);
}

test('everything that crosses the two contracts is plain data and survives a copy', async () => {
  const desk = trading('messages'), { feed, broker, controls, sent } = await windowOn(desk), heard: Update[] = [];
  const stop = feed.subscribe({ ids: ['RELIANCE', 'ITC', 'NOBODY'], quote: true, depth: 20, trades: true, bars: '5m' }, (u) => heard.push(...u));
  const placed = await broker.place(order({ type: 'limit', price: desk.feed.quote('RELIANCE').bandLow }));
  assert.ok(placed.ok);
  await broker.place(order({ instrument: 'ITC' })); controls!.step(5);
  await broker.change(placed.id, { qty: 50 }); await broker.cancel(placed.id); await broker.margin([order()]); await broker.place(order({ qty: 0 }));
  await broker.place(order({ instrument: 'ITC', exits: { stop: desk.feed.quote('ITC').bandLow } })); await broker.protect('ITC', 'intraday', {}); await broker.convert('ITC', 'intraday', 50); await broker.note(); await feed.traded('ITC');
  for (const interval of INTERVALS) await feed.candles('RELIANCE', interval, ...ALL);
  controls!.speed(60); desk.pass(500); stop();
  assert.deepEqual(new Set(heard.map((u) => u.kind)), new Set(['quote', 'depth', 'trades', 'bar']));
  assert.deepEqual(new Set(sent.map((m) => m.kind)), new Set(['hello', 'about', 'watch', 'unwatch', 'ask', 'answer', 'frame', 'step', 'speed']));
  for (const m of sent) { plain(m); assert.deepEqual(structuredClone(m), m); }
  await assert.rejects(feed.candles('NOBODY', '1m', ...ALL), /no instrument/);
});

test('a pane hears everything once, and then only what changes', async () => {
  const desk = trading('watch'), { feed, controls, sent } = await windowOn(desk), heard: Update[][] = [];
  const stop = feed.subscribe({ ids: ['RELIANCE'], quote: true, depth: 5 }, (u) => heard.push(u));
  assert.deepEqual(heard.map((u) => u.map((x) => x.kind)), [['quote', 'depth']]);
  controls!.speed(0); desk.pass(1000); desk.pass(1000);
  assert.equal(heard.length, 1, 'a paused market says nothing');
  controls!.step(30);
  assert.equal(heard.length, 2);
  stop(); controls!.step(30);
  assert.equal(heard.length, 2);
  assert.ok(sent.some((m) => m.kind === 'frame' && m.clock?.speed === 0));
});

test('a chart that hears only what changes ends up with the bars the feed would give it, at any pace', async () => {
  for (const stretch of [7, 60, 400]) {
    const desk = trading('bars'), { feed, controls } = await windowOn(desk), kept = new Map<number, Candle>(), before = feed.clock().time;
    feed.subscribe({ ids: ['RELIANCE'], bars: '1m' }, (all) => { for (const u of all) if (u.kind === 'bar') kept.set(u.bar.time, u.bar); });
    controls!.speed(0);
    for (let done = 0; done < 1200; done += stretch) controls!.step(stretch);
    assert.deepEqual([...kept.values()].filter((b) => b.time >= before), await feed.candles('RELIANCE', '1m', before, Infinity), `${stretch} seconds at a time`);
    assert.ok(kept.size > 15);
  }
});

test('a fill reaches the blotter in the same message as its trade reaches the tape', async () => {
  const desk = trading('together'), { feed, broker, controls, sent } = await windowOn(desk);
  feed.subscribe({ ids: ['TITAN'], trades: true }, () => {});
  await broker.place(order({ instrument: 'TITAN', qty: 7 }));
  assert.equal(broker.account().orders[0]!.state, 'sent', 'it is on the blotter by the time its answer comes');
  sent.length = 0;
  controls!.step(1);
  const frames = sent.filter((m): m is Frame => m.kind === 'frame'), first = frames[0]!;
  assert.equal(frames.length, 1);
  assert.equal(first.account!.fills.reduce((a, f) => a + f.qty, 0), 7);
  assert.ok(first.updates[0]!.updates.some((u) => u.kind === 'trades' && u.trades.some((t) => t.time === first.account!.fills[0]!.time)));
});

test('two windows see one market', async () => {
  const desk = trading('windows'), a = await windowOn(desk), b = await windowOn(desk);
  await a.broker.place(order());
  a.controls!.step(3);
  assert.deepEqual([b.broker.account(), b.feed.clock()], [a.broker.account(), a.feed.clock()]);
  assert.equal(b.broker.account().positions[0]!.qty, 100);
});

test('the feed says it is simulated, names every company, and quotes the indices only when all of them trade', async () => {
  const { feed: { about } } = await windowOn(deskOf('about'));
  assert.deepEqual([about.simulated, about.instruments.map((i) => i.kind)], [true, ['share', 'share', 'share', 'share']]);
  assert.ok(about.calendar.some((e) => e.what === 'weekly expiry' && e.date === '2026-12-29'));
});

const whole = new SimDesk({ seed: 'the whole market', date: DATE, wire: 'normal' });
whole.run(HOURS.opens + 20 * 60 + 17);
const { feed: floor } = whole, indices = floor.about.instruments.filter((i) => i.kind === 'index');

test('an index opens, ranges, trades and is charted like a share, and INDIA VIX stands beside it', () => {
  assert.deepEqual([indices.length, indices[0]!.id, indices.at(-1)!.id], [10, 'NIFTY', 'INDIAVIX']);
  for (const { id, previousClose, tick, members, gauge } of indices) {
    const q = floor.quote(id), day = floor.candles(id, '1d', ...ALL), minutes = floor.candles(id, '1m', ...ALL), today = minutes.filter((c) => clockOf(c.time) >= DATE);
    assert.deepEqual([day.at(-2)!.close, minutes.filter((c) => clockOf(c.time) < DATE).at(-1)!.close], [previousClose, previousClose], id);
    assert.deepEqual([today[0]!.open, Math.max(...today.map((c) => c.high)), Math.min(...today.map((c) => c.low)), today.at(-1)!.close, today.reduce((a, c) => a + c.volume, 0)], [q.open, q.high, q.low, q.last, q.volume], id);
    assert.ok([q.open, q.high, q.low, q.last].every((px) => px > 0 && px % tick === 0) && Math.abs(q.last / previousClose - 1) < (gauge ? 0.3 : 0.05), id);
    assert.deepEqual([floor.forming(id, '5m').at(-1)!.close, floor.candles(id, '100t', ...ALL), today.length, day.length], [q.last, [], 21, 501], id);
    if (members) assert.ok(Math.abs(members.reduce((a, m) => a + m.part, 0) - 1) < 1e-9 && members.every((m) => m.part > 0), id);
    assert.equal(members === undefined, id === 'INDIAVIX');
    assert.equal(q.volume > 0, id !== 'INDIAVIX');
  }
  assert.throws(() => floor.quote('NIFTYNOWHERE'), RangeError);
});

test('what its members did adds up to what an index did', () => {
  for (const { id, members, previousClose } of indices) {
    if (!members) continue;
    const moved = members.reduce((a, m) => a + m.part * (floor.quote(m.id).last / floor.about.instruments.find((i) => i.id === m.id)!.previousClose - 1), 0);
    assert.ok(Math.abs(previousClose * (1 + moved) - floor.quote(id).last) <= 5, id);
  }
});

test('the market as one crowd is what its charts add up to, and grows by whole minutes', () => {
  const first = floor.crowd(), shares = floor.about.instruments.filter((i) => i.kind === 'share'), opens = first.times[0]!, last = first.minutes.at(-1)!, ended = shares.map((i) => floor.candles(i.id, '1m', opens, opens + 20 * 60));
  assert.deepEqual([clockOf(opens), first.times.length, first.minutes.length, first.many, first.before, first.books], [`${DATE}T09:15`, 20, 20, 50, [], undefined]);
  const moves = ended.map((c, i) => c.at(-1)!.close / shares[i]!.previousClose - 1), paid = ended.map((c) => c.reduce((a, b) => a + b.volume * (b.high + b.low + b.close) / 3, 0) / c.reduce((a, b) => a + b.volume, 0));
  assert.deepEqual([last.up, last.down, last.above, last.together], [moves.filter((x) => x > 0).length, moves.filter((x) => x < 0).length, ended.filter((c, i) => c.at(-1)!.close > paid[i]!).length, undefined]);
  assert.ok(last.apart > 0.1 && last.apart < 5 && first.leans.buying + first.leans.selling > 0.1 && first.leans.buying + first.leans.selling < 1 + 1e-9);
  whole.run(12 * 60);
  const later = floor.crowd();
  assert.deepEqual([later.minutes.slice(0, 20), later.minutes.length, later.minutes.findIndex((m) => m.together !== undefined)], [first.minutes, 32, 29]);
});

test('charts join history to the live day without a seam, on every interval', () => {
  const desk = trading('candles'), { feed } = desk, id = 'HDFCBANK', previous = feed.about.instruments.find((i) => i.id === id)!.previousClose, sound = (c: Candle[]) => c.every((x, i) => x.low <= Math.min(x.open, x.close) && x.high >= Math.max(x.open, x.close) && (i === 0 || c[i - 1]!.time < x.time));
  desk.run(HOURS.opens + 3 * 60 * 60 + 90 - desk.market.view.tick);
  const minutes = feed.candles(id, '1m', ...ALL), yesterday = minutes.filter((c) => clockOf(c.time) < DATE), today = minutes.filter((c) => clockOf(c.time) >= DATE);
  assert.deepEqual([yesterday.length, yesterday.at(-1)!.close, clockOf(yesterday.at(-1)!.time), clockOf(today[0]!.time)], [30 * MINUTES, previous, '2026-12-23T15:29', `${DATE}T09:15`]);
  const q = feed.quote(id);
  assert.deepEqual([today[0]!.open, Math.max(...today.map((c) => c.high)), Math.min(...today.map((c) => c.low)), today.at(-1)!.close, today.reduce((a, c) => a + c.volume, 0)], [q.open, q.high, q.low, q.last, q.volume]);
  for (const interval of INTERVALS) {
    const bars = feed.candles(id, interval, ...ALL), last = bars.at(-1)!;
    assert.ok(sound(bars), interval);
    assert.deepEqual([last.close, feed.forming(id, interval)], [q.last, [last]], interval);
  }
  const volume = (interval: '1m' | '15m' | '1h') => feed.candles(id, interval, ...ALL).reduce((a, c) => a + c.volume, 0);
  assert.deepEqual([volume('15m'), volume('1h')], [volume('1m'), volume('1m')]);
  // Who arrived is known for today and not for the days before, and it adds up on every interval.
  const prints = feed.prints(id, 0), arrived = (side: 'buy' | 'sell') => prints.reduce((a, t) => a + (t.side === side ? t.qty : 0), 0);
  for (const interval of ['1m', '15m', '1d', '100t'] as const) { const bars = feed.candles(id, interval, ...ALL).filter((c) => c.bought !== undefined), sum = (of: 'bought' | 'sold') => bars.reduce((a, c) => a + c[of]!, 0); assert.deepEqual([sum('bought'), sum('sold')], [arrived('buy'), arrived('sell')], interval); assert.ok(bars.every((c) => clockOf(c.time) >= DATE)); }
  const counted = feed.candles(id, '100t', ...ALL); assert.ok(counted.length === Math.ceil(prints.length / 100) && sound(counted) && counted.reduce((a, c) => a + c.volume, 0) === prints.reduce((a, t) => a + t.qty, 0));
  assert.deepEqual(feed.candles(id, '1h', ...ALL).slice(-4).map((c) => clockOf(c.time).slice(11)), ['09:15', '10:15', '11:15', '12:15']);
  assert.equal(feed.candles(id, '1d', ...ALL).length, 501);
  assert.ok(feed.candles(id, '1w', ...ALL).every((c, i, all) => i === 0 || c.time - all[i - 1]!.time >= 3 * 86_400));
  const [from, to] = [today[3]!.time, today[9]!.time];
  assert.deepEqual(feed.candles(id, '1m', from, to), today.slice(3, 9));
});

test('a few days of minutes are the same whether they are asked for alone or with all the others', () => {
  const { feed } = trading('few days'), id = 'ITC', from = feed.about.day[0]!.from - 6 * 86_400;
  const few = feed.candles(id, '5m', from, Infinity), all = feed.candles(id, '5m', ...ALL).filter((c) => c.time >= from);
  assert.ok(few.length > 250 && few.length < 450, String(few.length)); assert.deepEqual(few, all);
});

test('for all fifty companies, the feed’s last bar of history closes at today’s previous close', () => {
  const { feed } = deskOf('fifty', undefined, COMPANIES.map((c) => c.id)), history = openHistory('fifty', DATE);
  const shares = feed.about.instruments.filter((i) => i.kind === 'share');
  assert.equal(shares.length, 50);
  for (const { id, previousClose } of shares) assert.deepEqual([feed.candles(id, '1d', ...ALL).at(-1)!.close, history.minutes(id, 1).at(-1)!.close], [previousClose, previousClose]);
});

test('no screen imports the market, and the rule that says so works', () => {
  assert.deepEqual(checkAll(), []);
  assert.equal(checkFile('ui/chip.tsx', `import { openDay } from '@nepenthe/market-core';`).length, 1);
  assert.equal(checkFile('panes/tape.tsx', `import type { SimDesk } from '../market/desk.ts';`).length, 1);
  assert.equal(checkFile('panes/tape.tsx', `const x = await import("../../../market-core/src/day.ts");`).length, 1);
  assert.equal(checkFile('contract/feed.ts', `import { h } from 'solid-js';`).length, 1);
  assert.deepEqual(checkFile('panes/tape.tsx', `import type { Feed } from '../contract/feed.ts';\nconst w = new Worker(new URL('../market/worker.ts', import.meta.url));`), []);
  assert.deepEqual(checkFile('market/feed.ts', `import { openDay } from '@nepenthe/market-core';`), []);
});

test('the feed and the broker say how the day is set out, and it goes that way', async () => {
  const desk = deskOf('stages'), { feed, broker, controls } = await windowOn(desk), { day } = feed.about, came = new Map([[feed.clock().phase, feed.clock().time]]);
  controls!.speed(0);
  while (feed.clock().phase !== 'after') { controls!.step(60); const { phase, time } = feed.clock(); if (!came.has(phase)) came.set(phase, time); }
  assert.deepEqual(day.map((s) => `${s.phase} ${clockOf(s.from).slice(11)}`), ['pre-open 09:00', 'trading 09:15', 'closing 15:30', 'after 15:40']);
  assert.deepEqual([...came.keys()], day.map((s) => s.phase));
  for (const s of day) assert.ok(came.get(s.phase)! - s.from >= 0 && came.get(s.phase)! - s.from <= 60, s.phase);
  assert.ok(broker.squareOff > day[1]!.from && broker.squareOff < day[2]!.from);
});

test('what traded at each price adds up to the day, and joins the trades that come after it without a seam', async () => {
  const desk = trading('traded'), { feed, controls } = await windowOn(desk), after = new Map<number, number>();
  desk.run(700);
  const { until, at } = await feed.traded('RELIANCE'), volume = desk.feed.quote('RELIANCE').volume, sum = (all: Iterable<[number, number]>) => [...all].reduce((a, [, n]) => a + n, 0);
  assert.equal(sum(at), volume);
  feed.subscribe({ ids: ['RELIANCE'], trades: true }, (updates) => { for (const u of updates) if (u.kind === 'trades') for (const t of u.trades) if (t.time >= until) after.set(t.px, (after.get(t.px) ?? 0) + t.qty); });
  for (let i = 0; i < 40; i++) controls!.step(7);
  assert.equal(volume + sum(after), desk.feed.quote('RELIANCE').volume);
});
