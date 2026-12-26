import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Bar } from '../src/chart/bars.ts';
import { STUDIES, studyOf } from '../src/study/studies.ts';
import { FAMILIES, Running } from '../src/study/study.ts';

interface Saved { bars: [number, number, number, number, number, number][]; at: number[]; studies: Record<string, (number | null)[][]> }
const reference = JSON.parse(readFileSync(new URL('reference.json', import.meta.url), 'utf8')) as { series: Record<string, Saved> };
const barsOf = (s: Saved): Bar[] => s.bars.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
/**
 * TA-Lib begins two studies in a way of its own: MACD's two averages on one bar, and ADX on a sum of one bar less. An average
 * forgets how it began, so these are compared from where that no longer shows in the sixth place.
 */
const SETTLES: Record<string, number> = { MACD: 300, ADX: 400 };

test('thirty studies match two published libraries to six places on five series', () => {
  let compared = 0;
  const seen = new Set<string>();
  for (const [name, saved] of Object.entries(reference.series)) for (const [key, lines] of Object.entries(saved.studies)) {
    const run = new Running(studyOf(key)!);
    run.set(barsOf(saved));
    seen.add(key);
    lines.forEach((line, n) => line.forEach((theirs, i) => {
      const at = saved.at[i]!, ours = run.lines[n]![at]!;
      if (theirs === null || at < (SETTLES[key] ?? 0)) return;
      compared++;
      assert.ok(Math.abs(ours - theirs) <= 1e-6 + Math.abs(theirs) * 1e-12, `${key} line ${n} on ${name}, bar ${at}: ${ours} and ${theirs}`);
    }));
  }
  assert.equal(seen.size, 30);
  assert.ok(compared > 8000, `${compared} numbers`);
});

const saved = reference.series['RELIANCE 1m']!, bars = barsOf(saved).map((b, i) => ({ ...b, bought: i % 3 ? b.volume : 0, sold: i % 3 ? 0 : b.volume })), money = (n: number) => n.toFixed(2);

test('a bar that is asked about as it forms leaves no trace, and arriving one by one is the same as all at once', () => {
  for (const study of STUDIES) {
    const whole = new Running(study), live = new Running(study);
    whole.set(bars); live.set(bars.slice(0, 300));
    for (const b of bars.slice(300)) {
      // The bar opens, runs up, runs down and closes, as a live one does.
      live.hear({ ...b, high: b.open, low: b.open, close: b.open, volume: 1, bought: 1, sold: 0 }); live.hear({ ...b, low: b.open, close: b.high }); live.hear({ ...b, close: b.low }); live.hear(b);
    }
    assert.deepEqual(live.lines, whole.lines, study.key);
  }
});

test('every study says something in words at every bar, and never a number that is not there', () => {
  const words = new Map<string, Set<string>>();
  for (const study of STUDIES) for (const [name, series] of Object.entries(reference.series)) {
    const run = new Running(study), its = name === 'RELIANCE 1m' ? bars : barsOf(series);
    run.set(its);
    for (let i = 320; i < its.length; i += 7) { const says = run.says(money, i); assert.ok(says.length > 3 && !/NaN|undefined|Infinity/.test(says), `${study.key} on ${name}: ${says}`); (words.get(study.key) ?? words.set(study.key, new Set()).get(study.key)!).add(says.replaceAll(/[\d.:,]+/g, '#')); }
  }
  for (const [key, said] of words) assert.ok(said.size > 1, `${key} always says ${[...said].join()}`);
  assert.deepEqual([...new Set(STUDIES.map((s) => s.family))].sort(), [...FAMILIES].sort());
  assert.equal(new Set(STUDIES.map((s) => s.key)).size, STUDIES.length);
});

test('the four studies that no library has are right by hand', () => {
  const DAY = 86_400, OPEN = 9.25 * 3600, bar = (day: number, minute: number, close: number, volume: number, more: Partial<Bar> = {}): Bar => ({ time: day * DAY + OPEN + minute * 60, open: close, high: close + 1, low: close - 1, close, volume, ...more });
  const last = (key: string, its: Bar[], ...inputs: number[]) => { const run = new Running(studyOf(key)!, inputs); run.set(its); return run.lines.map((l) => l.at(-1)); };
  const three = [bar(1, 0, 100, 10), bar(1, 1, 104, 30), bar(2, 0, 90, 20), bar(2, 1, 95, 20), bar(3, 0, 97, 50), bar(3, 1, 96, 4)];
  assert.deepEqual(last('PDL', three), [96, 89, 95]);
  // By the second minute 40 had traded on both days before, and 54 today.
  assert.deepEqual(last('RVOL', three, 2), [54 / 40]);
  const pushed = [bar(1, 0, 100, 10, { bought: 10, sold: 0 }), bar(2, 0, 100, 9, { bought: 2, sold: 7 }), bar(2, 1, 100, 5, { bought: 4, sold: 1 })];
  assert.deepEqual([last('DELTA', pushed), last('CVD', pushed)], [[3], [-2]]);
  assert.ok(Number.isNaN(last('DELTA', three)[0]!), 'without the sides there is no delta');
  assert.deepEqual(last('RVOL', three, 3), [NaN]);
});

test('an input is kept within its bounds', () => { assert.deepEqual(new Running(studyOf('RSI')!, [1]).inputs, [2]); assert.deepEqual(new Running(studyOf('BB')!, [30]).inputs, [30, 2]); });

test('thirty sessions of minutes are studied in a blink, and one more trade costs next to nothing', () => {
  const many = Array.from({ length: 11_250 }, (_, i) => ({ ...bars[i % bars.length]!, time: 86_400 * (20_000 + Math.floor(i / 375)) + 33_300 + (i % 375) * 60 })), five = ['EMA', 'BB', 'RSI', 'MACD', 'VWAP'].map((k) => new Running(studyOf(k)!));
  const from = performance.now(); for (const r of five) r.set(many); const all = performance.now() - from;
  const then = performance.now(); for (let i = 0; i < 1000; i++) for (const r of five) r.hear({ ...many.at(-1)!, close: 1300 + i / 100 }); const each = (performance.now() - then) / 1000;
  assert.ok(all < 400 && each < 0.5, `${all.toFixed(0)} ms for all, ${each.toFixed(3)} ms for a trade`);
});
