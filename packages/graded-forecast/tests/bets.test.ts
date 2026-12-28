import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastOutcome, oldDays, outcomeOf, placed, readBets, spoken, tally, type Bet, type Outcome } from '../core/bets.ts';
import { cityOfDay, closesAt, dayOf, indiaDay, isOpen, openDay } from '../core/days.ts';
import type { City, Today } from '../core/pack.ts';

const bet = (more: Partial<Bet> = {}): Bet => ({ day: 20_000, city: 'delhi', temp: 21, rain: 0.2, saw: false, ...more });
const at = (time: string) => Date.parse(time);
/** A city whose columns are given by name. What is not given is missing. */
const city = (first: number, days: number, columns: Record<string, number[]>): City => ({ first, days, column: (name: string) => Float64Array.from(columns[name] ?? new Array<number>(days).fill(NaN)) }) as unknown as City;

test('tomorrow can be bet on until it is midnight in India', () => {
  const tomorrow = dayOf('2026-12-28');
  assert.equal(openDay(at('2026-12-27T18:29:59Z')), tomorrow);
  assert.equal(openDay(at('2026-12-27T18:30:00Z')), tomorrow + 1);
  assert.equal(closesAt(tomorrow), at('2026-12-27T18:30:00Z'));
  assert.equal(indiaDay(closesAt(tomorrow)), tomorrow);
  assert.ok(isOpen(tomorrow, at('2026-12-27T00:00:00Z')) && !isOpen(tomorrow, at('2026-12-27T18:30:00Z')));
});

test('every city has its day before any has a second one', () => {
  assert.equal(new Set(Array.from({ length: 30 }, (_, d) => cityOfDay(20_000 + d, 30))).size, 30);
});

test('the first bet on a city and a day stands', () => {
  const one = placed([], bet()), two = placed(one, bet({ temp: 30, saw: true })), three = placed(two, bet({ city: 'leh' }));
  assert.deepEqual(two, [bet()]);
  assert.equal(three.length, 2);
  assert.equal(placed(three, bet({ day: 20_001 })).length, 3);
});

test('only bets are read back from the device', () => {
  assert.deepEqual(readBets(JSON.stringify([bet(), bet({ rain: null }), bet({ temp: 90 }), bet({ rain: 3 }), { day: 1 }, null, 'x', { ...bet(), temp: '21' }])), [bet(), bet({ rain: null })]);
  for (const text of [null, '', 'not json', '{}', 'null']) assert.deepEqual(readBets(text), []);
});

test('the forecasters speak of the open evening only when the newest run reaches it', () => {
  const row = [[11, 12, 13, 14, 15]], today = { run: '2026-12-27', pm: { ai: row, physics: row, best: [[null, 12.5, 13, 14, 15]], half: [[2, 2.1, 2.2, 2.3, 2.4]] } } as unknown as Today;
  assert.deepEqual(spoken(today, 0, at('2026-12-27T10:00:00Z')), { ahead: 1, said: { ai: 11, physics: 11, best: null }, half: 2 });
  assert.equal(spoken(today, 0, at('2026-12-28T10:00:00Z'))!.said.best, 12.5);
  assert.equal(spoken(today, 0, at('2027-01-01T10:00:00Z')), null);
  assert.equal(spoken(today, 0, at('2026-12-26T10:00:00Z')), null);
});

test('a day is graded by what was said of it on the day before', () => {
  const c = city(100, 3, { airport_pm: [20, 22, NaN], rain: [0, 1, NaN], ai_pm_1: [21, 5, 5], physics_pm_1: [19, 5, 5], best_pm_1: [20.5, 5, 5], half_pm_1: [2, 9, 9] });
  assert.deepEqual(outcomeOf(c, 101), { day: 101, temp: 22, rain: 1, before: 20, said: { ai: 21, physics: 19, best: 20.5 }, half: 2 });
  assert.equal(outcomeOf(c, 102)!.temp, null);
  // Nobody forecast the first day, and the last has not come.
  assert.equal(outcomeOf(c, 100), null);
  assert.equal(outcomeOf(c, 103), null);
});

test('the last graded day is read from the evening half', () => {
  const both = (x: number) => [[0], [x]], today = { last: { day: '2026-12-26', airport: both(22), rain: [0], said: { ai: both(22.3), physics: both(21.4), best: [[0], [null]] } } } as unknown as Today;
  assert.deepEqual(lastOutcome(today, 0), { day: dayOf('2026-12-26'), temp: 22, rain: 0, before: null, said: { ai: 22.3, physics: 21.4, best: null }, half: null });
  assert.equal(lastOutcome({ last: null } as unknown as Today, 0), null);
});

const outcome = (temp: number | null, best: number | null = 21): Outcome => ({ day: 1, temp, rain: 0, before: 18, said: { ai: 19, physics: 23, best }, half: 2 });
test('everyone is averaged over the same days, and a day with a gap counts for nobody', () => {
  const score = tally([{ temp: 20, outcome: outcome(20) }, { temp: 26, outcome: outcome(22) }, { temp: 0, outcome: outcome(null) }, { temp: 0, outcome: outcome(20, null) }]);
  assert.deepEqual(score, { days: 2, miss: { you: 2, ai: 2, physics: 2, best: 1, before: 3 } });
  assert.equal(tally([{ temp: 0, outcome: outcome(null) }]), null);
});

test('old days are complete, well apart, and as many as there are', () => {
  const full = (n: number) => Array.from({ length: n }, (_, i) => 20 + (i % 5)), columns = { airport_pm: full(400), ai_pm_1: full(400), physics_pm_1: full(400), best_pm_1: full(400).map((x, i) => (i < 200 ? NaN : x)) };
  let n = 0;
  const days = oldDays(city(1000, 400, columns), 10, () => (n = (n + 0.37) % 1)).map((o) => o.day);
  assert.equal(days.length, 10);
  for (const a of days) for (const b of days) assert.ok(a === b || Math.abs(a - b) >= 14);
  // Our best model is needed too, so nothing before the 201st day can be asked.
  assert.ok(Math.min(...days) > 1200);
  assert.ok(oldDays(city(1000, 40, { airport_pm: full(40), ai_pm_1: full(40), physics_pm_1: full(40), best_pm_1: full(40) }), 10, Math.random).length <= 3);
});
