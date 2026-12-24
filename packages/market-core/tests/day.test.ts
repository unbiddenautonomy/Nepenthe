import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { DAY_TICKS, openDay, RULESET, RulesetError, STARTING_CASH, TICKERS, type Input, type Market } from '../src/index.ts';
import { hidden } from '../src/hidden.ts';
import { runGolden, type Golden } from './golden.ts';

const day = (seed: string) => ({ ruleset: RULESET, seed, wire: 'normal' as const });
const buy = (qty: number, more: object = {}): Input => ({ type: 'order', ticker: 'CLUB', side: 'buy', kind: 'market', qty, ...more } as Input);

test('the golden days hold, or the ruleset has a new number', () => {
  const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8')) as Golden;
  assert.equal(golden.ruleset, RULESET, 'run npm run golden for the new ruleset');
  assert.equal(golden.days.length, 20);
  for (const { seed, hash } of golden.days) assert.equal(runGolden(seed), hash, `${seed} gave a different tape under the same ruleset`);
});

test('a day replays from its seed and inputs, however it is stepped', () => {
  const live = openDay(day('replay'));
  live.step(400); live.submit(buy(3000)); live.submit(buy(500, { kind: 'limit', px: live.view.quote('CLUB').last - 20 }));
  live.step(7); live.submit({ type: 'cancel', orderId: 2 });
  live.step(900); live.submit(buy(3000, { side: 'sell' }));
  live.step(DAY_TICKS);
  const again = openDay(day('replay'), live.inputs());
  while (again.view.tick < DAY_TICKS) again.step(37);
  assert.equal(again.hash(), live.hash());
  assert.deepEqual(again.view.account(), live.view.account());
  assert.deepEqual(again.inputs(), live.inputs());
  const untouched = openDay(day('replay')); untouched.step(DAY_TICKS);
  assert.notEqual(untouched.hash(), live.hash());
});

test('another seed is another day', () => {
  const run = (s: string) => { const m = openDay(day(s)); m.step(300); return m.hash(); };
  assert.notEqual(run('one'), run('two'));
});

test('a day from another ruleset is refused, not replayed as something else', () => {
  assert.throws(() => openDay({ ...day('x'), ruleset: RULESET + 1 }), RulesetError);
});

test('inputs the market could not act on are refused', () => {
  const m = openDay(day('bad'));
  for (const bad of [buy(0), buy(1.5), buy(NaN), buy(10, { kind: 'limit' }), buy(10, { kind: 'limit', px: 100.5 }), buy(10, { ticker: 'TSLA' }), buy(10, { side: 'both' }), buy(10, { kind: 'iceberg' }), { type: 'pump' } as unknown as Input])
    assert.throws(() => m.submit(bad), RangeError);
  assert.equal(m.inputs().length, 0);
  assert.throws(() => openDay(day('bad'), [{ id: 2, tick: 5, input: buy(1) }, { id: 1, tick: 6, input: buy(1) }]), RangeError);
  assert.throws(() => openDay(day('bad'), [{ id: 1, tick: 5, input: buy(1) }, { id: 2, tick: 4, input: buy(1) }]), RangeError);
});

test('the account follows its orders', () => {
  const m = openDay(day('account'));
  m.step(100);
  const { bid } = m.view.quote('CLUB');
  m.submit(buy(200)); m.submit(buy(100, { kind: 'limit', px: bid - 500 })); m.submit(buy(100, { side: 'sell', kind: 'stop', stopPx: bid - 900 }));
  m.step(1);
  let a = m.view.account();
  assert.deepEqual(a.orders.map((o) => [o.id, o.state, o.filled]), [[1, 'filled', 200], [2, 'open', 0], [3, 'open', 0]]);
  assert.equal(a.shares.CLUB, 200);
  assert.equal(a.cash, STARTING_CASH - a.fills.reduce((n, f) => n + f.px * f.qty, 0));
  assert.ok(a.fills.every((f) => f.orderId === 1 && f.tick === 100));
  assert.ok(m.view.trades('CLUB', 100).some((t) => t.buyer === 0));
  m.submit({ type: 'cancel', orderId: 2 }); m.submit({ type: 'cancel', orderId: 99 }); m.step(1);
  a = m.view.account();
  assert.equal(a.orders[1]!.state, 'cancelled');
});

test('an account cannot spend or short more than it is worth, and can always close', () => {
  const m = openDay(day('limits'));
  m.step(10); m.submit(buy(20_000)); m.submit(buy(20_000, { side: 'sell' })); m.submit(buy(9000)); m.step(5); m.submit(buy(2000, { ticker: 'FLAT' })); m.submit(buy(9000, { side: 'sell' })); m.step(5);
  assert.deepEqual(m.view.account().orders.map((o) => o.state), ['refused', 'refused', 'filled', 'refused', 'filled']);
  assert.equal(m.view.account().shares.CLUB, 0);
});

test('cash and shares are conserved, every book stays quoted and uncrossed, and the day runs in under a second', () => {
  for (const seed of ['sound-1', 'sound-2', 'sound-3']) {
    const m = openDay(day(seed)), start = performance.now();
    m.step(DAY_TICKS);
    assert.ok(performance.now() - start < 1000);
    const { cash, shares } = hidden(m).holdings();
    assert.equal(cash.reduce((a, b) => a + b, 0), STARTING_CASH);
    for (const s of shares) assert.equal(s.reduce((a, b) => a + b, 0), 0);
    const watched = openDay(day(seed));
    while (watched.view.tick < DAY_TICKS) { watched.step(1); for (const { id } of TICKERS) { const q = watched.view.quote(id); assert.ok(q.bid > 0 && q.ask > q.bid); } }
  }
});

test('buying a lot and selling it straight back loses money', () => {
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const m = openDay(day(`round-${i}`)); m.step(600);
    m.submit(buy(5000)); m.step(1); m.submit(buy(5000, { side: 'sell' })); m.step(1);
    total += m.view.account().cash - STARTING_CASH;
  }
  assert.ok(total < 0, `gained ${total / 100}`);
});

test('the view hands out copies, and says nothing of what a share is worth', () => {
  const m: Market = openDay(day('view')); m.step(50); m.submit(buy(10)); m.step(1);
  const before = JSON.stringify([m.view.account(), m.inputs()]);
  m.view.account().fills.length = 0; (m.inputs()[0]!.input as { qty: number }).qty = 5; m.view.account().shares.CLUB = 9;
  assert.equal(JSON.stringify([m.view.account(), m.inputs()]), before);
  assert.deepEqual(Object.keys(m.view).sort(), ['account', 'flags', 'headlines', 'quote', 'tick', 'trades', 'trust']);
});

test('the market core stays inside its 80 KB budget', async () => {
  const out = await build({ entryPoints: [new URL('../src/index.ts', import.meta.url).pathname], bundle: true, minify: true, write: false, format: 'esm' });
  const size = gzipSync(out.outputFiles[0]!.contents).length;
  assert.ok(size < 80 * 1024, `${size} bytes`);
});
