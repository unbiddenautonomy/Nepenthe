import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOURS } from '@nepenthe/market-core';
import type { Candle } from '../src/contract/feed.ts';
import type { Pressure } from '../src/desk/pressure.ts';
import { Past, pressed, rankOf, SIGNS, type Sign, type Vitals } from '../src/desk/vitals.ts';
import { deskOf } from './help.ts';

const DAY = 86_400, OPEN = 9.25 * 3600, ENDS = 15.5 * 3600, words = { rupees: (n: number) => n.toFixed(2), brief: (n: number) => String(Math.round(n)) };
const sign = (v: Vitals | undefined, name: (typeof SIGNS)[number]): Sign => v!.signs[SIGNS.indexOf(name)]!;

test('on two names every percentile is what a count by hand gives', () => {
  const desk = deskOf('vital signs', undefined, ['RELIANCE', 'ITC']);
  desk.run(HOURS.opens + 5400);
  const { feed } = desk, now = feed.clock(0).time, today = now - now % DAY, by = now % DAY - now % 60;
  for (const id of ['RELIANCE', 'ITC']) {
    const { tick, previousClose } = feed.about.instruments.find((i) => i.id === id)!, days = feed.candles(id, '1d', 0, Infinity), minutes = feed.candles(id, '1m', 0, Infinity);
    const v = new Past(id, days, minutes, today, tick).read(minutes.filter((b) => b.time >= today), now, ENDS, previousClose, tick, words);
    // Said again from the start, in the longest way there is.
    const dates = [...new Set(minutes.map((b) => Math.floor(b.time / DAY)))], one = (date: number, before: number) => {
      const bars = minutes.filter((b) => Math.floor(b.time / DAY) === date && b.time % DAY + 60 <= by), half = bars.filter((b) => b.time % DAY >= by - 1800), steps = half.slice(1).map((b, i) => Math.abs(b.close - half[i]!.close));
      return {
        Move: Math.abs(bars.at(-1)!.close / before - 1), 'Range used': (Math.max(...bars.map((b) => b.high)) - Math.min(...bars.map((b) => b.low))) / before, Activity: bars.reduce((a, b) => a + b.volume, 0),
        Cost: half.reduce((a, b) => a + b.volume * (b.high + b.low + b.close) / 3, 0) / half.reduce((a, b) => a + (b.high - b.low) / tick, 0), straight: Math.abs(half.at(-1)!.close - half[0]!.close) / steps.reduce((a, s) => a + s, 0), span: (Math.max(...half.map((b) => b.high)) - Math.min(...half.map((b) => b.low))) / before,
      };
    };
    const mine = one(today / DAY, previousClose), then = dates.slice(-31, -1).map((d) => one(d, days.filter((x) => Math.floor(x.time / DAY) < d).at(-1)!.close));
    assert.equal(then.length, 30);
    // A volatile name is ranked by its range, and any other by how straight it goes.
    for (const name of ['Move', 'Range used', 'Activity', 'Cost', 'State'] as const) {
      const by = name !== 'State' ? name : sign(v, name).more === 'Wider' ? 'span' : 'straight', less = then.filter((x) => x[by] < mine[by]).length + then.filter((x) => x[by] === mine[by]).length / 2, { rank, cases } = sign(v, name);
      assert.ok(Math.abs(rank! - less / 30) < 1e-9 && cases === 30, `${id} ${name}: ${rank} and by hand ${less / 30}`);
    }
    const usual = days.slice(-61, -1), before = days.slice(-62, -2), normal = usual.reduce((a, d, i) => a + Math.abs(d.close / before[i]!.close - 1), 0) / 60;
    assert.match(sign(v, 'Move').says, new RegExp(`^${(mine.Move / normal).toFixed(1)} normal days? (up|down)$`));
    assert.equal(sign(v, 'Activity').says, `${(mine.Activity / (then.reduce((a, x) => a + x.Activity, 0) / 30)).toFixed(1)} times usual`);
  }
});

/** Sessions of a hundred thousand paise that go nowhere, each minute with one move up and one down, and a hundred shares. */
const flat = (day: number, shares = 100, base = 100_000): Candle[] => Array.from({ length: 375 }, (_, i) => ({ time: day * DAY + OPEN + i * 60, open: base, high: base + 100, low: base - 100, close: base + (i % 2 ? 50 : -50), volume: shares }));
const FIRST = 20_000, made = (n: number) => { const all = Array.from({ length: n }, (_, i) => flat(FIRST + i, 100 + i)); return { minutes: all.flat(), days: all.map((bars, i): Candle => ({ time: (FIRST + i) * DAY, open: 100_000, high: 101_000, low: 99_000, close: 100_000 + (i % 2 ? 500 : -500), volume: bars.length * 100 })), today: FIRST + n }; };

test('the words follow the numbers', () => {
  const { minutes, days, today } = made(70), past = new Past('X', days, minutes, today * DAY, 5), at = (hhmm: number) => today * DAY + hhmm, before = days.at(-1)!.close;
  const bars = flat(today, 400).map((b, i) => (i < 60 ? b : { ...b, open: b.open + (i - 60) * 40, high: b.high + (i - 60) * 40, low: b.low + (i - 60) * 40, close: b.close + (i - 60) * 40 })), v = past.read(bars, at(OPEN + 7200 + 30), ENDS, before, 10, words);
  assert.equal(v!.by, OPEN + 7200, 'only whole minutes are counted');
  // The closes go back and forth by 1,000 paise in 100,000, so a normal day is one percent.
  assert.equal(sign(v, 'Move').says, '1.9 normal days up');
  assert.equal(sign(v, 'Range used').says, '127% of a usual day by 11:15');
  assert.equal(sign(v, 'Activity').says, `${(400 / 154.5).toFixed(1)} times usual`);
  assert.equal(sign(past.read(bars, at(OPEN + 7200 + 30), ENDS, before, 10, words, (t) => (t === at(OPEN + 7200) ? 16_000 : undefined)), 'Activity').says, '3.0 times usual', 'the desk’s own count of usual comes first');
  assert.equal(rankOf(sign(v, 'Activity'), v!.by), 'Busier than on every one of the last 30 days at 11:15.');
  assert.match(sign(v, 'Cost').why, /^The best bid and offer are ₹0\.10 apart, 2 ticks\. /);
  assert.match(sign(v, 'State').says, /^Trending up since 10:\d\d$/);
  assert.match(sign(past.read(flat(today), at(OPEN + 7200), ENDS, before, undefined, words), 'State').says, /^Ranging since 09:30$/);
  // After the close nothing changes any more.
  assert.deepEqual(past.read(bars, at(20 * 3600), ENDS, before, 10, words), past.read(bars, at(ENDS), ENDS, before, 10, words));
  assert.equal(past.read(bars, at(OPEN + 30), ENDS, before, 10, words), undefined, 'and before the first whole minute there is nothing to say');
});

test('under thirty cases it says too few, and gives no rank', () => {
  const { minutes, days, today } = made(12), v = new Past('X', days, minutes, today * DAY, 5).read(flat(today), today * DAY + OPEN + 600, ENDS, 100_000, 5, words);
  for (const name of ['Move', 'Range used', 'Activity', 'Cost'] as const) { assert.equal(sign(v, name).says, 'Too few days to say'); assert.equal(sign(v, name).rank, undefined); }
  assert.match(rankOf(sign(v, 'Activity'), v!.by), /^Not ranked\. Only 11 earlier days/);
  assert.equal(sign(v, 'State').says, 'Too early to say');
  assert.equal(sign(new Past('X', [], [], today * DAY, 5).read(flat(today), today * DAY + OPEN + 7200, ENDS, 100_000, 5, words), 'State').says, 'Too early to say');
});

test('the pressure says whether the trades are behind it', () => {
  const { minutes, days, today } = made(31), v = new Past('X', days, minutes, today * DAY, 5).read(flat(today), today * DAY + OPEN + 7200, ENDS, 100_000, 5, words)!, say = (waiting: number, changing: number, done: number, enough = true) => sign(pressed(v, { waiting: [0, waiting], changing: [0, changing], done: [0, done], enough } satisfies Pressure), 'Pressure');
  assert.deepEqual([say(-0.5, -0.2, -0.3), say(0.9, 0.4, -0.3), say(0.6, 0.3, 0), say(0.1, -0.1, 0), say(1, 1, 1, false)].map((s) => [s.says, s.way]), [['Leaning down, and trades agree', -1], ['Leaning up, but trades go the other way', 1], ['Leaning up, and trades are even', 1], ['Even', 0], ['Too quiet to say', 0]]);
  assert.match(rankOf(say(1, 1, 1), v.by), /^Not ranked/);
});
