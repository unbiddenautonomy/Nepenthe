import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFile } from '../scripts/check-rules.ts';
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { DAY_TICKS, HOURS, openGhost, RULESET, STAGED, tickAt, type DaySettings, type Input, type Market, type Staged } from '../src/index.ts';
import { KINDS, xray } from '../src/xray.ts';

const SOME = ['RELIANCE', 'HDFCBANK', 'TITAN', 'ITC', 'TATACONSUM'];
const day = (seed: string, script?: Staged[]): DaySettings => ({ ruleset: RULESET, seed, date: '2026-12-24', wire: 'normal', ...(script ? { script } : {}) });
const some = (seed: string, script?: Staged[]): Market => makeDay(day(seed, script), { companies: SOME });
const order = (side: 'buy' | 'sell', qty: number, more: object = {}): Input => ({ type: 'order', ticker: 'RELIANCE', side, kind: 'market', qty, ...more } as Input);

test('the holdings of all kinds of trader come to nothing at every tick, and agree with the ledger', () => {
  const m = some('kinds'), looks = [1, 400, HOURS.opens + 300, 5000, 9000, HOURS.closes + 10, DAY_TICKS];
  for (const at of looks) {
    m.step(at - m.view.tick);
    if (at === 5000) { m.submit(order('buy', 900)); m.submit(order('sell', 400, { kind: 'limit', px: m.view.quote('RELIANCE').ask + 100 })); }
    const { shares } = hidden(m).holdings(), { flow } = xray(m);
    SOME.forEach((ticker) => {
      const i = m.view.instruments.findIndex((x) => x.id === ticker), by = flow(ticker, 0, at), count = (from: number, many: number) => shares[i]!.slice(64 + from, 64 + from + many).reduce((a, b) => a + b, 0);
      assert.equal(KINDS.reduce((a, k) => a + by[k], 0), 0, `${ticker} at ${at}`);
      assert.deepEqual([by.you, by.maker, by.regular + by.early, by.value, by.trend], [shares[i]![0], count(0, 3), count(3, 18), count(21, 12), count(33, 6)]);
    });
  }
  // Any stretch comes to nothing too, and two that meet add up to the whole.
  const { flow } = xray(m), whole = flow('RELIANCE', 0, DAY_TICKS), first = flow('RELIANCE', 0, 7000), rest = flow('RELIANCE', 7000, DAY_TICKS);
  for (const k of KINDS) assert.equal(first[k] + rest[k], whole[k], k);
});

test('it knows who took the other side of each fill, and says when they were in on a line', () => {
  const at = tickAt('11:00:00'), script: Staged[] = [
    { tick: at, ticker: 'RELIANCE', kind: 'report', source: 'wire', way: 1, size: 2, true: true, story: 1, early: { from: at - 600, leaves: at + 300, times: 30 } },
    { tick: at + 900, ticker: 'ITC', kind: 'report', source: 'talk', way: -1, size: 1, true: false, story: 2 },
    { tick: at + 1000, ticker: 'ITC', kind: 'development', source: 'talk', way: -1, size: 1, true: false, story: 2, quiet: true },
  ], m = some('met', script);
  m.step(at - 601);
  // An offer that stands in front is what somebody in a hurry takes.
  for (let i = 0; i < 12; i++) { m.submit(order('sell', 400, { kind: 'limit', px: m.view.quote('RELIANCE').ask })); m.step(60); }
  m.submit(order('buy', 300)); m.step(1200);
  const { met, lines } = xray(m), fills = m.view.fills(0), all = met(), tape = m.view.trades('RELIANCE', 0).filter((t) => t.buyer === 0 || t.seller === 0);
  assert.equal(all.length, fills.length);
  assert.equal(tape.length, fills.length);
  assert.ok(all.some((x) => x.kind === 'early' && x.line === STAGED) && all.some((x) => x.kind !== 'early'), JSON.stringify(all));
  assert.ok(all.every((x, i) => x.came === (fills[i]!.side === 'buy')));
  all.forEach((x, i) => { if (x.kind === 'early') assert.ok(fills[i]!.tick >= at - 600 && fills[i]!.tick < at + 1200 && (fills[i]!.side === 'sell') === (fills[i]!.tick < at)); else assert.equal(x.line, undefined); });
  const told = lines().filter((l) => l.id >= STAGED), [true1, false1, quiet] = told;
  assert.equal(told.length, 3);
  assert.ok(true1!.true === true && true1!.moves > 0.005 && true1!.early!.qty > 1000 && true1!.early!.from === at - 600);
  assert.ok(false1!.true === false && false1!.moves === 0 && false1!.early === undefined && !false1!.quiet);
  assert.ok(quiet!.quiet && quiet!.true === false);
  assert.ok(lines().every((l) => l.tick < m.view.tick));
  // What it says a share is worth is what the crowd's own value is made of.
  assert.deepEqual(xray(m).worths(), m.view.instruments.map(({ id }) => hidden(m).fair(id)));
});

test('a ghost can be stepped on from where the two days part, and the gap is what the orders did', () => {
  const m = some('part');
  m.step(4000);
  const alone = openGhost(m, () => true, undefined, false);
  assert.equal(alone.view.tick, 4000);
  m.submit(order('buy', 4000)); m.step(600);
  const ghost = openGhost(m, () => true, undefined, false), sent = 4000;
  assert.equal(ghost.view.tick, sent);
  // Before the order acts nothing is different, and what everything is worth never is.
  assert.deepEqual(ghost.view.quote('RELIANCE'), m.fork(sent).view.quote('RELIANCE'));
  ghost.step(20);
  assert.equal(ghost.view.tick, sent + 20);
  const mid = (x: Market) => { const { bid, ask } = x.view.quote('RELIANCE'); return (bid + ask) / 2; };
  assert.ok(mid(m.fork(sent + 20)) > mid(ghost));
  assert.deepEqual(xray(ghost).worths(), xray(m.fork(sent + 20)).worths());
  ghost.step(DAY_TICKS);
  assert.equal(ghost.view.tick, m.view.tick);
});

test('nothing inside the core may reach the truth, so nothing hands it on by accident', () => {
  for (const file of ['index.ts', 'day.ts', 'ghost.ts', 'signals/drift.ts']) assert.ok(checkFile(file, 'export { xray } from "./xray.ts"'.replace('./', file.includes('/') ? '../' : './')).length > 0, file);
});
