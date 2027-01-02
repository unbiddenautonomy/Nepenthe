import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANIES, COUNTED, DAY_TICKS, GhostRecord, HALVES, HOURS, join, openHistory, packDays, packMinutes, RULESET, SERIES, tradingDay, type Bar, type Kept } from '@nepenthe/market-core';
import type { Book, Passbook } from '../src/contract/broker.ts';
import { tripsOf, secondsOf } from '../src/desk/score.ts';
import { SimDesk } from '../src/market/desk.ts';
import { goingOn, readPassbook, START } from '../src/market/passbook.ts';
import { Archive } from '../src/market/record.ts';
import { DATE, order, small, SOME, windowOn } from './help.ts';

const empty: Book = { cash: START, holds: [] }, held: Book = { cash: 5_000_000, holds: [{ instrument: 'ITC', qty: 100, cost: 4_000_000, exits: { stop: 30_000 } }] }, book = (date: string, done: boolean): Passbook => ({ date, done, morning: empty, now: held });

test('free play opens on the latest session, or where the account goes on', () => {
  // 2 January 2027 is a Saturday, and the session before it is Friday's.
  assert.deepEqual(goingOn('2027-01-02', undefined), { date: '2027-01-01', book: empty });
  assert.deepEqual(goingOn('2027-01-04', undefined), { date: '2027-01-04', book: empty });
  assert.deepEqual(goingOn('2027-01-02', book('2026-12-30', false)), { date: '2027-01-01', book: held, from: '2026-12-30' });
  // A day that was broken off begins again from its own morning, and one that is over does not come back.
  assert.deepEqual(goingOn('2027-01-02', book('2027-01-01', false)), { date: '2027-01-01', book: empty });
  assert.deepEqual(goingOn('2027-01-02', book('2027-01-01', true)), { date: '2027-01-04', book: held, from: '2027-01-01' });
  // Whoever has gone ahead of the calendar stays ahead of it.
  assert.deepEqual(goingOn('2027-01-02', book('2027-01-06', true)), { date: '2027-01-07', book: held, from: '2027-01-06' });
  assert.deepEqual(goingOn('2027-01-02', book('2027-01-06', false)), { date: '2027-01-06', book: empty });
});

test('a passbook from a device is taken whole or not at all', () => {
  const good = book('2026-12-30', true);
  assert.deepEqual(readPassbook(JSON.parse(JSON.stringify(good))), good);
  const bad = [undefined, null, 7, [], {}, { ...good, date: '2026-12-27' }, { ...good, date: 'yesterday' }, { ...good, now: undefined }, { ...good, now: { cash: 1.5, holds: [] } }, { ...good, now: { cash: 1e300, holds: [] } }, { ...good, now: { cash: 1, holds: [{ instrument: 'NOBODY', qty: 1, cost: 1 }] } }, { ...good, now: { cash: 1, holds: [{ instrument: 'ITC', qty: -1, cost: 1 }] } }, { ...good, now: { cash: 1, holds: [held.holds[0], held.holds[0]] } }];
  for (const x of bad) assert.equal(readPassbook(x), undefined, JSON.stringify(x));
  assert.deepEqual(readPassbook({ ...good, now: { ...held, holds: [{ ...held.holds[0], exits: { stop: 'low', target: 50_000 } }] } })!.now.holds[0]!.exits, { target: 50_000 });
});

const day = (from: Book | number = START, seed = 'overnight') => new SimDesk({ seed, date: DATE, wire: 'normal' }, from, small(seed));
test('shares for delivery stay past the day, and everything else is money', async () => {
  const desk = day(), window = await windowOn(desk);
  desk.run(HOURS.opens + 300);
  desk.broker.place(order({ instrument: 'ITC', product: 'delivery', qty: 200, exits: { stop: Math.floor(desk.feed.last('ITC') * 0.97 / 10) * 10 } }));
  desk.broker.place(order({ instrument: 'RELIANCE', qty: 50 }));
  desk.run(120);
  const during = await window.broker.passbook!(), { funds } = desk.broker.account();
  assert.equal(during.done, false);
  assert.deepEqual(during.morning, empty);
  assert.deepEqual(during.now.holds.map(({ instrument, qty }) => [instrument, qty]), [['ITC', 200]]);
  assert.equal(during.now.cash + 200 * desk.feed.last('ITC'), funds.worth);
  desk.run(DAY_TICKS);
  const after = await window.broker.passbook!(), [itc] = after.now.holds, end = desk.broker.account();
  assert.equal(after.done, true);
  assert.equal(itc!.qty, 200);
  assert.ok(itc!.exits!.stop! > 0);
  assert.equal(itc!.cost, end.fills.filter((f) => f.instrument === 'ITC').reduce((a, f) => a + f.px * f.qty, 0));
  assert.equal(after.now.cash + 200 * desk.feed.last('ITC'), end.funds.worth);
});

test('the next session opens with what was kept, marked at the last close, and sells it when asked', () => {
  const close = (id: string) => small('overnight').view.quote(id).previousClose, from: Book = { cash: 10_000_000, holds: [{ instrument: 'ITC', qty: 300, cost: 300 * close('ITC') - 150_000, exits: { stop: Math.round(close('ITC') * 0.9 / 10) * 10 } }] }, desk = day(from), morning = desk.broker.account();
  assert.equal(morning.funds.start, 10_000_000 + 300 * close('ITC'));
  assert.equal(morning.funds.worth, morning.funds.start + 300 * (desk.feed.last('ITC') - close('ITC')));
  assert.deepEqual(morning.carried, [{ instrument: 'ITC', qty: 300, px: close('ITC') }]);
  assert.equal(morning.positions[0]!.open, 300 * desk.feed.last('ITC') - from.holds[0]!.cost);
  assert.equal(morning.funds.free, from.cash);
  desk.run(HOURS.opens + 60);
  // The stop it came with waits in the market again.
  assert.deepEqual(desk.broker.account().orders.map((o) => [o.exit, o.request.qty, o.state]), [['stop', 300, 'waiting']]);
  assert.equal(desk.session.standing().score, desk.broker.worth() - morning.funds.start);
  assert.equal(desk.broker.place(order({ instrument: 'ITC', product: 'delivery', side: 'sell', qty: 301 })).ok, false);
  assert.equal(desk.broker.place(order({ instrument: 'ITC', product: 'delivery', side: 'sell', qty: 300 })).ok, true);
  desk.run(5);
  const sold = desk.broker.account(), got = sold.fills.reduce((a, f) => a + f.px * f.qty, 0);
  assert.equal(sold.positions[0]!.qty, 0);
  assert.equal(sold.funds.worth, from.cash + got - sold.funds.charges.total);
  assert.deepEqual(desk.broker.book(), { cash: sold.funds.worth, holds: [] });
  // The scorecard counts the night's gap and the day, and nothing that was made before.
  const now = desk.feed.clock(1).time, [trip] = tripsOf(sold, new Map([['ITC', secondsOf(desk.feed.prints('ITC', 0))]]), now, desk.feed.about.day[0]!.from);
  assert.deepEqual([trip!.way, trip!.qty, trip!.still, trip!.entry, trip!.gross], [1, 300, false, close('ITC'), got - 300 * close('ITC')]);
});

test('the same book and the same orders give the same account', () => {
  const run = (stretch: number) => { const desk = day(held); while (desk.market.view.tick < HOURS.opens + 900) desk.run(stretch); desk.broker.place(order({ instrument: 'TITAN', product: 'delivery', qty: 7 })); while (desk.market.view.tick < HOURS.opens + 1800) desk.run(stretch); return [desk.market.hash(), desk.broker.book()]; };
  assert.deepEqual(run(900), run(36));
});

/** A record of another world, so that what comes from it can be told from what is drawn. */
const FIRST = '2026-12-01', dates: string[] = [];
for (let d = FIRST; d < DATE; d = tradingDay(d, 1)) dates.push(d);
const elsewhere = openHistory('elsewhere', DATE), minutes = SERIES.map((c) => (SOME.includes(c.id) ? elsewhere.minutes(c.id, dates.length) : [])), bars = (c: number, date: string): Bar[] => minutes[c]!.filter((b) => b.date === date), flat = (date: string): Bar => ({ date, tick: HOURS.opens, open: 100_000, high: 100_000, low: 100_000, close: 100_000, volume: 1 });
const days = dates.map((date): Kept => ({ date, hash: '0123456789abcdef', ticks: COMPANIES.map(() => 5), bars: SERIES.map((_, c) => (minutes[c]!.length ? join(bars(c, date)) : flat(date))), evening: { date, flows: { foreign: { bought: 5e11, sold: 9e11 }, domestic: { bought: 7e11, sold: 1e11 } }, blocks: [], delivered: COMPANIES.map(({ id }) => ({ ticker: id, share: 0.5 })) }, marks: Array.from({ length: HALVES }, (_, h) => ({ up: 20 + h, above: 25, apart: 1 + h / 10, together: 0.2, spread: 1, depth: 1 })) }));
const record = (ruleset = RULESET) => packDays('a desk', ruleset, SERIES.map(() => 100_000), COMPANIES.map(() => Array.from({ length: HALVES }, () => ({ spread: 10, depth: 5000 }))), COMPANIES.map(() => COUNTED.map((by) => by / 375)), days), at = COMPANIES.findIndex((c) => c.id === 'ITC');

test('yesterday on a chart is yesterday as it traded, and its minutes are fetched when somebody looks', async () => {
  const asked: string[] = [], reads = async (name: string) => { asked.push(name); await Promise.resolve(); if (name === 'days') return record(); if (!name.includes(`/${String(at).padStart(2, '0')}-`)) throw new Error('not there'); return packMinutes(RULESET, dates.map((date) => ({ date, tick: 5, bars: bars(at, date) }))); };
  const archive = (await Archive.open('a desk', reads))!, closes = archive.record.closes(DATE)!, desk = new SimDesk({ seed: 'a desk', date: DATE, wire: 'normal', closes }, START, small('a desk'), { archive, from: dates.at(-3)! }), window = await windowOn(desk), all = [0, Infinity] as const;
  const daily = await window.feed.candles('ITC', '1d', ...all);
  assert.deepEqual(asked, ['days']);
  assert.deepEqual(daily.slice(-dates.length).map((c) => [c.open, c.high, c.low, c.close]), days.map((d) => { const b = d.bars[at]!; return [b.open, b.high, b.low, b.close]; }));
  const [one, two] = await Promise.all([window.feed.candles('ITC', '1m', ...all), window.feed.candles('ITC', '5m', ...all)]), yesterday = bars(at, dates.at(-1)!);
  assert.equal(asked.length, 2, 'two charts of one name ask once');
  assert.deepEqual(one.slice(-yesterday.length).map((c) => c.close), yesterday.map((b) => b.close));
  assert.equal(two.at(-1)!.close, yesterday.at(-1)!.close);
  // A file that does not come is drawn, and is not asked for again.
  await assert.rejects(window.feed.candles('SBIN', '1m', ...all), /no instrument/);
  assert.ok((await window.feed.candles('RELIANCE', '1m', ...all)).length > 10_000);
  assert.ok((await window.feed.candles('RELIANCE', '3m', ...all)).length > 3000);
  assert.equal(asked.filter((n) => n !== 'days').length, 2);

  const papers = await window.feed.papers(2);
  assert.deepEqual(papers.map((p) => [p.date, p.flows.foreign.sold, p.delivered.length]), dates.slice(-2).map((d) => [d, 9e11, 50]));
  const { away, next } = window.play!;
  assert.equal(next, '2026-12-28');
  assert.deepEqual(away, { from: dates.at(-3), missed: 2, holds: [] });
});

test('the market as a crowd is held against the same minute of the days that were kept', async () => {
  const archive = (await Archive.open('a desk', () => Promise.resolve(record())))!, desk = new SimDesk({ seed: 'a desk', date: DATE, wire: 'normal' }, START, small('a desk'), { archive }), at = (minute: number) => { desk.run(HOURS.opens + minute * 60 - desk.market.view.tick); return desk.feed.crowd(); };
  const early = at(20), { before, books } = at(45);
  assert.deepEqual([early.before, before.length], [[], dates.length]);
  // Halfway between the first half hour and the second.
  assert.deepEqual(before[0], { up: 20.5, above: 25, apart: 1.05, together: 0.2, spread: 1, depth: 1 });
  assert.ok(books!.spread > 0 && books!.depth > 0);
});

test('a record of another world or of other rules is left alone', async () => {
  assert.equal(await Archive.open('another', () => Promise.resolve(record())), undefined);
  assert.equal(await Archive.open('a desk', () => Promise.resolve(record(RULESET - 1))), undefined);
  assert.equal(await Archive.open('a desk', () => Promise.resolve(new Uint8Array(9))), undefined);
  assert.equal(await Archive.open('a desk', () => Promise.reject(new Error('offline'))), undefined);
  assert.ok(new GhostRecord(record()).dates.length === dates.length);
});
