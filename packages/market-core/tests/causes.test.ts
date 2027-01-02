import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixturesOn, quarterBefore } from '../src/calendar.ts';
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { DAY_TICKS, HOURS, openHistory, RULESET } from '../src/index.ts';
import { ln } from '../src/maths.ts';
import { COMPANIES, CUES, LEVELS_ON, type CueId } from '../src/rulebook.ts';
import { reportsOf } from '../src/world/fixtures.ts';
import { World, worldOf } from '../src/world/world.ts';
import { xray } from '../src/xray.ts';

const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / x.length, day = (seed: string, date: string, companies?: string[]) => makeDay({ ruleset: RULESET, seed, date, wire: 'normal' }, companies ? { companies } : { crowd: null });
/** Least squares: how much `y` moves for one unit of each `x`, with the others held still. */
function regress(xs: readonly (readonly number[])[], y: readonly number[]): number[] {
  const n = xs.length, m = xs.map((a) => [...xs.map((b) => a.reduce((sum, v, i) => sum + v * b[i]!, 0)), a.reduce((sum, v, i) => sum + v * y[i]!, 0)]);
  for (let p = 0; p < n; p++) for (let row = 0; row < n; row++) if (row !== p) { const by = m[row]![p]! / m[p]![p]!; for (let c = p; c <= n; c++) m[row]![c]! -= by * m[p]![c]!; }
  return m.map((row, p) => row[n]! / row[p]!);
}

test('each cause moves the companies it should, the way it should', () => {
  const causes: number[][] = CUES.map(() => []), moves: number[][] = COMPANIES.map(() => []);
  for (let n = 0; n < 4; n++) {
    const world = new World(`causes-${n}`), last = world.placeOf(LEVELS_ON);
    for (let at = 1; at < last; at++) {
      const before = world.session(at - 1), s = world.session(at);
      CUES.forEach((_, k) => causes[k]!.push(s.stands.closes[k]! - before.stands.closes[k]! * (CUES[k]!.id === 'flows' ? 0 : 1)));
      COMPANIES.forEach((_, i) => moves[i]!.push(s.closes[i]! - before.closes[i]!));
    }
  }
  const found = moves.map((m) => regress(causes, m)), at = (cause: CueId, id: string) => found[COMPANIES.findIndex((c) => c.id === id)]![CUES.findIndex((c) => c.id === cause)]! / COMPANIES.find((c) => c.id === id)!.volatility;
  const up: Record<CueId, string[]> = {
    us: ['TCS', 'INFY', 'HCLTECH', 'TECHM', 'HDFCBANK', 'LT'], crude: ['ONGC', 'COALINDIA'], rupee: ['INFY', 'TCS', 'SUNPHARMA', 'DRREDDY', 'CIPLA'], rates: [], metals: ['TATASTEEL', 'JSWSTEEL', 'HINDALCO'],
    rural: ['HINDUNILVR', 'ITC', 'NESTLEIND', 'M&M', 'BAJAJ-AUTO', 'EICHERMOT'], flows: ['HDFCBANK', 'ICICIBANK', 'RELIANCE'],
  }, down: Partial<Record<CueId, string[]>> = { crude: ['INDIGO', 'ASIANPAINT'], rates: ['HDFCBANK', 'SBIN', 'BAJFINANCE', 'SHRIRAMFIN', 'MARUTI', 'M&M'] };
  for (const [cause, ids] of Object.entries(up)) for (const id of ids) assert.ok(at(cause as CueId, id) > 0.1, `${cause} lifts ${id}: ${at(cause as CueId, id).toFixed(2)}`);
  for (const [cause, ids] of Object.entries(down)) for (const id of ids) assert.ok(at(cause as CueId, id) < -0.1, `${cause} hurts ${id}: ${at(cause as CueId, id).toFixed(2)}`);
  // IT follows US shares most closely, and the heaviest names follow foreign flows.
  assert.ok(at('us', 'TCS') > at('us', 'ITC') * 1.5 && at('flows', 'HDFCBANK') > at('flows', 'SUNPHARMA') * 1.5);
});

test('weeks have weather: each kind drifts its own way, rougher in a fall, and lasts for days', () => {
  const of: Record<string, { moves: number[]; storms: number[] }> = {}, runs: number[] = [], W = COMPANIES.reduce((a, c) => a + c.weight, 0);
  for (let n = 0; n < 12; n++) {
    const world = new World(`weather-${n}`), last = world.placeOf(LEVELS_ON);
    for (let at = 1; at < last; at++) {
      const before = world.session(at - 1), s = world.session(at), mine = of[s.regime] ??= { moves: [], storms: [] };
      mine.moves.push(COMPANIES.reduce((a, c, i) => a + c.weight * (s.closes[i]! - before.closes[i]!), 0) / W); mine.storms.push(s.storm);
      if (world.session(at + 1).held === 0) runs.push(s.held + 1);
    }
  }
  const drift = (r: string) => mean(of[r]!.moves), rough = (r: string) => mean(of[r]!.storms);
  assert.deepEqual(Object.keys(of).sort(), ['choppy range', 'correction', 'panic', 'quiet rise', 'recovery']);
  assert.ok(drift('quiet rise') > 0.0006 && drift('recovery') > 0.002 && drift('correction') < -0.003 && drift('panic') < -0.006 && Math.abs(drift('choppy range')) < 0.0008, Object.keys(of).map((r) => `${r} ${drift(r)}`).join());
  assert.ok(rough('quiet rise') < rough('choppy range') && rough('choppy range') < rough('correction') && rough('correction') < rough('panic'));
  assert.ok(Math.min(...runs) >= 3 && mean(runs) > 7 && mean(runs) < 20, `weather lasts ${mean(runs)} sessions`);
});

test('every company tells its results once a quarter, inside the weeks it is given', () => {
  const { ended, tellBy } = quarterBefore('2027-01-20'), reports = reportsOf('tells', ended, tellBy), world = worldOf('tells');
  assert.deepEqual([ended, tellBy, quarterBefore('2026-05-20')], ['2026-12-31', '2027-02-14', { ended: '2026-03-31', tellBy: '2026-05-30' }]);
  assert.ok(reports.length === COMPANIES.length && reports.every((r) => r.date > ended && r.date <= tellBy));
  const told: string[] = [];
  for (let at = world.placeOf('2027-01-01'); at <= world.placeOf('2027-02-12'); at++) {
    const { date, events, tonight } = world.session(at), today = events.filter((e) => e.kind === 'result');
    assert.ok(today.length <= 2 && today.every((e) => e.tick > HOURS.opens && e.tick < HOURS.closes) && (today.length === 0 && tonight.length === 0 || fixturesOn(date).includes('results season')));
    told.push(...today.map((e) => COMPANIES[e.company]!.id), ...tonight.map((r) => COMPANIES[r.company]!.id));
  }
  assert.deepEqual(told.sort(), COMPANIES.map((c) => c.id).sort());
});

test('results are known ahead by name, and by number only once they are told', () => {
  const world = worldOf('due'), place = Array.from({ length: 40 }, (_, i) => world.placeOf('2027-01-04') + i).find((p) => world.session(p).events.some((e) => e.kind === 'result') && world.session(p).tonight.length > 0 && world.session(p - 1).tonight.length > 0)!;
  const { date, events, tonight } = world.session(place), event = events.find((e) => e.kind === 'result')!, m = day('due', date), of = (when: string) => m.view.results().filter((r) => r.when === when);
  assert.ok(of('last evening').every((r) => r.actual) && of('today').every((r) => !r.actual) && of('this evening').length === tonight.length && of('this evening').every((r) => !r.actual));
  m.step(event.tick);
  assert.ok(of('today').every((r) => !r.actual) && m.view.headlines(0).every((h) => h.kind !== 'result'));
  m.step(1);
  const line = m.view.headlines(event.tick)[0]!, mine = m.view.results().find((r) => r.ticker === line.ticker)!;
  assert.deepEqual([line.kind, line.ticker, line.figures!.map((f) => f.what)], ['result', COMPANIES[event.company]!.id, ['growth', 'margin']]);
  assert.deepEqual(mine.actual, { growth: line.figures![0]!.actual, margin: line.figures![1]!.actual });
  m.step(DAY_TICKS);
  assert.ok(m.view.results().every((r) => r.actual));
});

test('a cause moves all day, jumps at the hour of its event, and ends where the world says', () => {
  const world = worldOf('hour'), date = '2027-02-05', place = world.placeOf(date), rates = CUES.findIndex((c) => c.id === 'rates'), [policy] = world.session(place).events, m = day('hour', date), at = () => m.view.cues()[rates]!.last;
  assert.deepEqual([policy!.kind, policy!.tick, policy!.company], ['policy', HOURS.policy, -1]);
  assert.ok(m.view.cues().every((c, k) => c.last === c.open && Math.abs(c.previousClose / world.cause(k, place - 1, 'closes') - 1) < 1e-12 || c.id === 'flows'));
  m.step(HOURS.policy); const before = at(); m.step(1); const jump = at() - before;
  assert.ok(Math.sign(jump) === Math.sign(policy!.cause!.by) && Math.abs(jump) > 0.001, `${jump} on a surprise of ${policy!.cause!.by}`);
  assert.equal(m.view.headlines(HOURS.policy)[0]!.ticker, '*');
  m.step(DAY_TICKS);
  m.view.cues().forEach((c, k) => assert.ok(Math.abs(c.last - world.cause(k, place, 'closes')) < 1e-6 * Math.max(1, Math.abs(c.last)), c.id));
  const closes = openHistory('hour', '2027-02-08').cue('rates', 2);
  assert.ok(closes[1]!.date === date && Math.abs(closes[1]!.close - at()) < 1e-9);
});

test('every cause passes through its known level, on the day the levels are from', () => {
  const world = new World('known'), place = world.placeOf(LEVELS_ON);
  CUES.forEach((c, k) => { if (c.id !== 'flows') assert.ok(Math.abs(world.cause(k, place, 'closes') / c.level - 1) < 1e-9, c.id); });
});

test('the X-ray says what moved a share, and the parts add up to all of it', () => {
  const ids = ['ONGC', 'TCS', 'SBIN'], m = day('parts', '2027-02-01', ids), world = worldOf('parts'), place = world.placeOf('2027-02-01'), x = xray(m), sum = (p: ReturnType<typeof x.pulls>['day']) => Object.values(p.causes).reduce((a, b) => a + b, 0) + p.market + p.industry + p.company + p.fixtures + p.stories;
  m.step(HOURS.budget + 3600);
  ids.forEach((id) => {
    const i = COMPANIES.findIndex((c) => c.id === id), opens = world.worth(i, place, 'opens');
    assert.ok(Math.abs(sum(x.pulls(id).night) - ln(opens / world.worth(i, place - 1, 'closes'))) < 1e-9, id);
    assert.ok(Math.abs(sum(x.pulls(id).day) - ln(hidden(m).fair(id) / opens)) < 1e-9, id);
  });
  assert.ok(x.pulls('SBIN').day.fixtures !== 0, 'the budget moved it');
  assert.equal(x.weather().kind, 'event');
  assert.ok(x.lines().some((l) => l.kind === 'budget' && l.ticker === '*'));
});

test('the calendar can be left out of a day, and its hour then passes like any other', () => {
  const m = makeDay({ ruleset: RULESET, seed: 'hour', date: '2027-02-05', wire: 'normal', off: ['fixtures'] }, { crowd: null });
  m.step(DAY_TICKS);
  assert.ok(m.view.headlines(0).every((h) => h.kind !== 'policy'));
});
