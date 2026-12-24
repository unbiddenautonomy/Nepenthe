import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayNumber, dayOf, fixturesOn, frontMonth, isTradingDay, monthlyExpiry, tradingDay, weekday, weeklyExpiry } from '../src/calendar.ts';
import { bandStep, COMPANIES, DAY_TICKS, freezeQty, haltFor, HOURS, INDICES, lotSize, tickAt, tickSize, tickSizeDay } from '../src/rulebook.ts';
import { checkRulebook, loadRules } from '../scripts/check-rulebook.ts';

test('every part of the rulebook names its sources, and an old one is reported', () => {
  const rules = loadRules();
  assert.deepEqual(checkRulebook(rules, new Date('2026-12-25')), { problems: [], warnings: [] });
  assert.ok(checkRulebook(rules, new Date('2027-05-01')).warnings.length >= Object.keys(rules.sources.sources).length);
  const { ticks: _, ...rest } = rules.rulebook;
  assert.equal(checkRulebook({ ...rules, rulebook: { ...rest, ticks: { shares: [] } } }, new Date('2026-12-25')).problems[0], 'rulebook: ticks names no source');
});

test('the calendar agrees with the one on the device, for forty years', () => {
  for (let n = dayNumber('2010-01-01'), t = Date.UTC(2010, 0, 1); n < dayNumber('2050-01-01'); n++, t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    assert.equal(dayOf(n), day);
    assert.equal(dayNumber(day), n);
    assert.equal(weekday(day), (new Date(t).getUTCDay() + 6) % 7);
  }
  for (const bad of ['2026-02-29', '2026-13-01', '26-1-1', 'today', '2026-12-32']) assert.throws(() => dayNumber(bad), RangeError);
});

test('holidays and weekends are skipped, and the budget Sunday is not', () => {
  assert.equal(tradingDay('2026-12-24', 1), '2026-12-28');
  assert.equal(tradingDay('2026-12-28', -1), '2026-12-24');
  assert.ok(isTradingDay('2026-02-01') && !isTradingDay('2026-02-07') && !isTradingDay('2026-12-25'));
});

test('contracts expire on a Tuesday, or the session before a holiday', () => {
  assert.equal(weeklyExpiry('2026-12-24'), '2026-12-29');
  assert.equal(weeklyExpiry('2026-12-29'), '2026-12-29');
  assert.equal(weeklyExpiry('2026-10-15'), '2026-10-19', 'the Tuesday is a holiday');
  assert.equal(weeklyExpiry('2026-10-21'), '2026-10-27');
  assert.deepEqual(['2026-11', '2026-12', '2027-01', '2027-02'].map(monthlyExpiry), ['2026-11-23', '2026-12-29', '2027-01-25', '2027-02-23']);
  assert.deepEqual(['2026-12-29', '2026-12-30'].map(frontMonth), ['2026-12', '2027-01']);
});

test('the calendar knows its fixtures', () => {
  assert.deepEqual(fixturesOn('2026-12-29'), ['weekly expiry', 'monthly expiry']);
  assert.deepEqual(fixturesOn('2027-02-01'), ['budget', 'auto sales', 'results season']);
  assert.deepEqual(fixturesOn('2026-12-04'), ['policy']);
  assert.deepEqual(fixturesOn('2027-03-31'), ['rebalance']);
  assert.deepEqual(fixturesOn('2027-05-28'), ['results season']);
  assert.deepEqual(fixturesOn('2027-06-03'), []);
});

test('the day runs from 09:00 to 15:45 at a tick a second', () => {
  assert.equal(DAY_TICKS, 24_300);
  assert.deepEqual([HOURS.opens, HOURS.closes, HOURS.closing.matches, HOURS.derivativesClose], [900, 23_400, 24_000, 24_300]);
});

test('tick sizes step at the exchange’s prices', () => {
  assert.deepEqual([24_999, 25_000, 99_999, 100_000, 499_999, 500_000, 999_999, 1_000_000, 2_000_000].map((p) => tickSize('shares', p)), [1, 5, 5, 10, 10, 50, 50, 100, 500]);
  assert.deepEqual([1_499_999, 2_580_000, 6_460_000].map((p) => tickSize('indexFutures', p)), [5, 10, 20]);
  assert.equal(tickSizeDay('2026-12-24'), '2026-11-30');
});

test('fifty companies, each whole, and every index made of them', () => {
  assert.equal(COMPANIES.length, 50);
  assert.equal(new Set(COMPANIES.map((c) => c.id)).size, 50);
  assert.ok(Math.abs(COMPANIES.reduce((a, c) => a + c.weight, 0) - 100) < 0.1);
  for (const c of COMPANIES) {
    assert.ok(Number.isInteger(c.level) && c.level > 0 && c.volatility > 0.01 && c.volatility < 0.03 && c.turnover > 5e8 && c.margin > 0.17, c.id);
    assert.ok(Object.values(c.lots).every(Number.isInteger));
  }
  assert.deepEqual(INDICES.map((i) => i.of.length), [50, 5, 12, 4, 5, 3, 4, 4, 5]);
});

test('a lot belongs to an expiry', () => {
  assert.deepEqual(['2026-12', '2027-01', '2027-06'].map((m) => lotSize('HDFCBANK', m)), [650, 750, 750]);
  assert.equal(lotSize('NIFTY', '2026-12'), 65);
  assert.throws(() => lotSize('WIPRO', '2026-12'), RangeError);
  assert.equal(freezeQty('NIFTY'), 27 * 65);
  assert.equal(freezeQty('TITAN'), Infinity);
});

test('the index halts for as long as the rule says', () => {
  const minutes = (move: number, at: string) => { const h = haltFor(move, tickAt(at)); return h && (h.ticks === 'day' ? 'day' : h.ticks / 60); };
  assert.deepEqual([minutes(0.09, '10:00'), minutes(-0.1, '12:59'), minutes(0.1, '13:00'), minutes(0.1, '14:30')], [undefined, 45, 15, undefined]);
  assert.deepEqual([minutes(-0.15, '12:00'), minutes(-0.16, '13:30'), minutes(-0.15, '14:00'), minutes(0.2, '09:20')], [105, 45, 'day', 'day']);
});

test('a stock’s band widens as the regulator says', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((n) => bandStep(n, tickAt('11:00'))).map((s) => [s.widens, s.wait / 60]), [[0.05, 15], [0.05, 15], [0.03, 30], [0.03, 30], [0.02, 60], [0.02, 60]]);
  assert.equal(bandStep(0, tickAt('15:00')).wait, 300);
  assert.equal(bandStep(2, tickAt('15:00')).wait, 1800);
});
