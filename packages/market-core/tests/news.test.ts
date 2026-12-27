import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tradingDay } from '../src/calendar.ts';
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { credibility, DAY_TICKS, HOURS, openGhost, PRESS, RULESET, type DaySettings, type Input, type RumourInput, type Staged, type System } from '../src/index.ts';
import { NEWS } from '../src/news/settings.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { worldOf } from '../src/world/world.ts';

/** Three banks, two in IT and one alone in its industry. */
const SOME = ['HDFCBANK', 'ICICIBANK', 'SBIN', 'TCS', 'INFY', 'LT'], DATE = '2026-12-24';
/** A company's usual movement on a day as rough as that of a world. */
const volatility = (id: string, seed: string) => { const world = worldOf(seed); return COMPANIES.find((c) => c.id === id)!.volatility * world.session(world.placeOf(DATE)).storm; };
const settings = (seed: string, off: System[] = [], date = DATE): DaySettings => ({ ruleset: RULESET, seed, date, wire: 'normal', off });
const day = (seed: string, off?: System[]) => makeDay(settings(seed, off), { companies: SOME, checkpoints: false });
const rumour = (more: Partial<RumourInput> = {}): Input => ({ type: 'rumour', ticker: 'HDFCBANK', score: 80, confidence: 90, credibility: 100, novelty: 100, ...more });
const T = HOURS.opens + 500;

test('a rumour of strength zero leaves the tape exactly as it was', () => {
  const plain = day('zero'); plain.step(T + 6000);
  for (const nothing of [rumour({ credibility: 0 }), rumour({ score: 0, confidence: 100 }), rumour({ ticker: '*', credibility: 0 })]) {
    const m = day('zero'); m.step(T); m.submit(nothing); m.step(6000);
    assert.equal(m.hash(), plain.hash());
    assert.equal(m.view.headlines(0).filter((h) => h.source === 'visitor').length, 1);
  }
});

test('a rumour moves belief and never worth, by the company’s own usual day, and belief comes back', () => {
  const m = day('belief', ['stories', 'mill', 'links']); m.step(T); m.submit(rumour()); m.step(1);
  const h = hidden(m), gap = () => Math.log(h.belief('HDFCBANK') / h.fair('HDFCBANK')), full = 0.8 * NEWS.visitorSize * NEWS.move * volatility('HDFCBANK', 'belief');
  assert.ok(Math.abs(gap() - full) < 1e-4, String(gap()));
  m.step(NEWS.rumourHalfLife);
  assert.ok(Math.abs(gap() - full / 2) < 1e-4);
  assert.equal(h.belief('LT'), h.fair('LT'));
});

test('news for the whole market reaches every company at a third, and news of one reaches the largest others in its industry', () => {
  const m = day('flags', ['stories', 'mill']); m.step(T); m.submit(rumour({ ticker: '*', score: 90 })); m.step(1);
  assert.deepEqual(m.view.flags(0).map((f) => [f.ticker, f.linked]), SOME.map((id) => [id, false]));
  const reached = (ticker: string) => { const one = day('flags', ['stories', 'mill']); one.step(T); one.submit(rumour({ ticker })); one.step(300); return one.view.flags(0); };
  const flags = reached('HDFCBANK'), [soon, late] = NEWS.linkDelay as [number, number];
  assert.deepEqual(flags.map((f) => [f.ticker, f.linked, Math.sign(f.score)]).sort(), [['HDFCBANK', false, 1], ['ICICIBANK', true, 1], ['SBIN', true, 1]]);
  assert.ok(flags.filter((f) => f.linked).every((f) => f.tick >= T + soon && f.tick <= T + late));
  assert.deepEqual([reached('INFY').length, reached('LT').length], [2, 1]);
});

test('shocks on one company land apart', () => {
  const m = day('queue', ['stories', 'mill', 'links']); m.step(T);
  for (let i = 0; i < 4; i++) m.submit(rumour({ score: 100 }));
  m.step(100);
  assert.deepEqual(m.view.flags(0).map((f) => f.tick), [0, 1, 2, 3].map((i) => T + i * NEWS.apart));
});

test('a ghost with nothing left out is the same day, and one shadows its day step for step', () => {
  const m = day('ghost'); m.step(HOURS.opens + 300);
  const same = openGhost(m, () => false), without = openGhost(m, (i) => i.input.type === 'rumour'), plain = day('ghost');
  m.submit(rumour()); m.submit({ type: 'order', ticker: 'LT', side: 'buy', kind: 'market', qty: 100 });
  m.step(700); same.step(700); without.step(700);
  assert.equal(same.hash(), m.hash());
  assert.notEqual(without.hash(), m.hash());
  assert.equal(without.view.fills(0).reduce((a, f) => a + f.qty, 0), 100);
  same.step(500);
  assert.equal(same.view.tick, m.view.tick);
  assert.throws(() => same.submit(rumour()));
  const visitorless = openGhost(m, () => true); plain.step(HOURS.opens + 1000);
  assert.equal(visitorless.hash(), plain.hash());
});

test('a ghost made late is the ghost made at the start', () => {
  const m = makeDay(settings('late'), { companies: SOME }), early = openGhost(m, (i) => i.input.type === 'rumour', (h) => h.story === 2);
  m.step(4000); m.submit(rumour()); m.submit({ type: 'order', ticker: 'TCS', side: 'sell', kind: 'market', qty: 400 }); m.step(6000);
  const late = openGhost(m, (i) => i.input.type === 'rumour', (h) => h.story === 2);
  early.step(DAY_TICKS);
  assert.equal(early.hash(), late.hash());
  assert.notEqual(late.hash(), m.hash());
});

test('leaving out a line leaves the rest of the wire as it was', () => {
  const m = day('line'), g = openGhost(m, () => false, (h) => h.story === 1);
  m.step(DAY_TICKS); g.step(DAY_TICKS);
  assert.deepEqual(g.view.headlines(0), m.view.headlines(0).filter((h) => h.story !== 1));
});

test('worth moves with true stories alone, by their full size, and belief ends where the truth is', () => {
  for (let i = 0; i < 8; i++) {
    const m = day(`truth-${i}`, ['mill', 'links']), none = day(`truth-${i}`, ['mill', 'links', 'stories']); m.step(DAY_TICKS); none.step(DAY_TICKS);
    for (const [t, id] of SOME.entries()) {
      const lines = hidden(m).lines().filter((l) => l.ticker === t), want = lines.filter((l) => l.kind === 'report' && l.story!.true).reduce((a, l) => a + l.story!.way * l.story!.size * NEWS.move * volatility(id, `truth-${i}`), 0);
      assert.ok(Math.abs(Math.log(hidden(m).fair(id) / hidden(none).fair(id)) - want) < 1e-9);
      if (lines.filter((l) => l.story).every((l) => l.source !== 'notices')) assert.ok(Math.abs(hidden(m).belief(id) / hidden(m).fair(id) - 1) < 1e-9);
    }
  }
});

test('trust follows the record of the day', () => {
  for (let i = 0; i < 6; i++) {
    const m = day(`trust-${i}`);
    assert.deepEqual([m.view.trust('notices'), m.view.trust('wire'), m.view.trust('talk')], [1, 0.9, 0.5]);
    m.step(DAY_TICKS);
    const settled = m.view.headlines(0).filter((h) => h.source === 'talk' && (h.kind === 'confirm' || h.kind === 'deny')), right = settled.filter((h) => h.kind === 'confirm').length;
    assert.equal(m.view.trust('talk'), (2 + right) / (4 + settled.length));
  }
});

test('what is public gives nothing away', () => {
  const m = day('public'); m.step(9000);
  assert.ok(m.view.headlines(0).length > 3 && m.view.headlines(0).every((h) => h.tick <= 9000));
  assert.ok(!/true|early|who|leak/.test(JSON.stringify(m.view.headlines(0))));
});

test('leaks come only before true stories, and every line prints while the market trades', () => {
  let leaks = 0, date = DATE;
  for (let i = 0; i < 300; i++, date = tradingDay(date, 1)) for (const l of hidden(makeDay(settings('leak', [], date), { crowd: null })).lines()) {
    assert.ok(l.tick >= HOURS.opens && l.tick < HOURS.closes);
    if (l.early && l.story) { assert.ok(l.story.true && l.kind === 'report' && l.early.from < l.tick); leaks++; }
  }
  assert.ok(leaks > 300);
});

test('the crowd tires of one voice', () => {
  const sent = [{ tick: 0, ticker: 'ITC', way: 1 }], half = PRESS.returns / 2;
  assert.equal(credibility([], 0, 'ITC', 1), 100);
  assert.equal(credibility(sent, 0, 'ITC', -1), 75);
  assert.equal(credibility(sent, half, 'LT', 1), 88);
  assert.equal(credibility(sent, PRESS.returns, 'ITC', 1), 50);
});

const staged = (more: Partial<Staged> = {}): Staged => ({ tick: T, ticker: 'INFY', kind: 'result', source: 'notices', way: 1, size: 2, true: true, story: 1, ...more });
const scene = (seed: string, script?: Staged[]) => makeDay({ ...settings(seed), ...(script ? { script } : {}) }, { companies: SOME, checkpoints: false });

test('a staged line prints when it is told to, and moves worth only when it is so', () => {
  const worth = (script: Staged[]) => { const m = scene('stage', script); m.step(T + 1); return Math.log(hidden(m).fair('INFY')); }, plain = worth([staged({ tick: T + 9000 })]), full = 2 * NEWS.move * volatility('INFY', 'stage');
  assert.ok(Math.abs(worth([staged()]) - plain - full) < 1e-4);
  assert.ok(Math.abs(worth([staged({ way: -1, size: 1 })]) - plain + full / 2) < 1e-4);
  assert.equal(worth([staged({ kind: 'report', source: 'talk', true: false })]), plain);
  const m = scene('stage', [staged({ source: 'talk', kind: 'report', true: false }), staged({ tick: T + 1200, source: 'talk', kind: 'deny', true: false }), staged({ tick: T + 1201, kind: 'neutral', story: 2 })]);
  m.step(T + 1300);
  assert.deepEqual(m.view.headlines(0).filter((h) => h.id >= 500).map((h) => [h.id, h.tick, h.kind, h.score, h.story]), [[500, T, 'report', 100, 501], [501, T + 1200, 'deny', -100, 501], [502, T + 1201, 'neutral', 0, undefined]]);
  assert.throws(() => scene('stage', [staged({ ticker: 'NOBODY' })]), /no company/);
});

test('word of mouth moves worth and the price, and is never printed or flagged', () => {
  const told = scene('mouth', [staged({ quiet: true, kind: 'report' })]), calm = scene('mouth', [staged({ quiet: true, kind: 'report', tick: T + 9000 })]);
  for (const m of [told, calm]) m.step(T + 1);
  assert.ok(Math.abs(Math.log(hidden(told).fair('INFY') / hidden(calm).fair('INFY')) - 2 * NEWS.move * volatility('INFY', 'mouth')) < 1e-4);
  for (const m of [told, calm]) m.step(600);
  assert.ok(told.view.quote('INFY').last > calm.view.quote('INFY').last);
  assert.ok(told.view.headlines(0).every((h) => h.id < 500) && told.view.flags(0).every((f) => f.headline < 500));
});

test('the day keeps clear of what is staged, and is otherwise the day it was', () => {
  for (const seed of ['a', 'b', 'c']) {
    const plain = hidden(scene(seed)).lines(), at = plain[3]!, script = [staged({ tick: at.tick + 100, ticker: 'LT' })], with_ = hidden(scene(seed, script)).lines(), own = with_.filter((l) => l.id < 500), lost = plain.filter((l) => !own.some((o) => o.id === l.id));
    assert.deepEqual(own, plain.filter((l) => !lost.includes(l)));
    assert.ok(lost.includes(at) && own.every((l) => SOME[l.ticker] !== 'LT' && Math.abs(l.tick - at.tick - 100) >= NEWS.wire.gap));
    // A story is told whole or not at all.
    for (const l of lost) if (l.story) assert.ok(!own.some((o) => o.story?.id === l.story!.id));
  }
  const m = scene('ghost', [staged({ early: { from: T - 300, leaves: T + 300, times: 4 } })]), calm = scene('ghost', [staged()]);
  m.step(T); calm.step(T);
  assert.ok(m.view.quote('INFY').last > calm.view.quote('INFY').last, 'whoever knew it early has bought');
  m.step(600);
  const ghost = openGhost(m, () => false, (h) => h.id === 500);
  assert.equal(ghost.view.headlines(0).filter((h) => h.id >= 500).length, 0);
  assert.ok(ghost.view.quote('INFY').last < m.view.quote('INFY').last);
  assert.equal(scene('ghost', []).fork(0).hash(), scene('ghost').hash());
});
