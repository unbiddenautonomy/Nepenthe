import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { copyState } from '../src/copy.ts';
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { CHECKPOINT_EVERY, DAY_TICKS, HOURS, openDay, openGhost, Pace, RULESET, SPEEDS, RulesetError, type DaySettings, type Input, type Market, type Stamped } from '../src/index.ts';

const SOME = ['RELIANCE', 'HDFCBANK', 'TITAN', 'ITC', 'TATACONSUM'];
const day = (seed: string, date = '2026-12-24'): DaySettings => ({ ruleset: RULESET, seed, date, wire: 'normal' });
const some = (seed: string, inputs: Stamped<Input>[] = []): Market => makeDay(day(seed), { inputs, companies: SOME });
const buy = (qty: number, more: object = {}): Input => ({ type: 'order', ticker: 'RELIANCE', side: 'buy', kind: 'market', qty, ...more } as Input);
const send = (m: Market, input: Input) => { const id = m.submit(input); m.step(1); return m.view.orders().find((o) => o.id === id)!; };

/** A day with a visitor in every part of it. */
function lived(seed: string): Market {
  const m = some(seed);
  m.step(100); m.submit(buy(300)); m.submit(buy(50, { kind: 'limit', px: 137_000 }));
  m.step(HOURS.opens + 400 - m.view.tick); m.submit(buy(3000)); m.submit(buy(500, { kind: 'limit', px: m.view.quote('RELIANCE').last - 200, shows: 50 }));
  m.step(7); m.submit({ type: 'cancel', orderId: 4 }); m.submit(buy(900, { ticker: 'ITC', kind: 'limit', px: m.view.quote('ITC').bid }));
  m.step(5200); m.submit({ type: 'rumour', ticker: 'RELIANCE', score: 80, confidence: 90, credibility: 100, novelty: 100 }); m.submit({ type: 'change', orderId: 6, qty: 400 });
  m.step(7000); m.submit(buy(3000, { side: 'sell' }));
  m.step(HOURS.closing.opens + 60 - m.view.tick); m.submit(buy(200, { side: 'sell' }));
  m.step(DAY_TICKS);
  return m;
}

test('a day replays from its settings and inputs, however it is stepped', () => {
  const live = lived('replay'), again = some('replay', live.inputs());
  while (again.view.tick < DAY_TICKS) again.step(37);
  assert.equal(again.hash(), live.hash());
  assert.deepEqual([again.view.orders(), again.view.fills(0), again.inputs()], [live.view.orders(), live.view.fills(0), live.inputs()]);
  const untouched = some('replay'); untouched.step(DAY_TICKS);
  assert.notEqual(untouched.hash(), live.hash());
  assert.ok(live.view.orders().some((o) => o.state === 'filled') && live.view.fills(0).length > 5);
});

test('the same orders give the same tape at every speed, paused and stepped', () => {
  const live = lived('speeds'), inputs = live.inputs();
  for (const speed of [...SPEEDS.filter((s) => s >= 20), 0]) {
    // Orders arrive on the tick they were given, however unevenly the frames come. Speed 0 is a paused market stepped by hand.
    const m = some('speeds'), pace = new Pace(speed);
    let sent = 0, frame = 0;
    pace.paused = speed === 0;
    while (m.view.tick < DAY_TICKS) {
      let due = pace.paused ? pace.pass(16) + 1 : pace.pass(8 + frame++ % 29);
      for (; due > 0; due--) { while (inputs[sent]?.tick === m.view.tick) m.submit(inputs[sent++]!.input); m.step(1); }
    }
    assert.equal(m.hash(), live.hash(), `at ${speed} times`);
  }
});

test('each speed gives its own number of seconds, and a laptop that slept does not rush to catch up', () => {
  for (const speed of SPEEDS) { const pace = new Pace(speed); let ticks = 0; for (let i = 0; i < 6000; i++) ticks += pace.pass(10); assert.ok(Math.abs(ticks - 60 * speed) <= 1, `${ticks} at ${speed}`); }
  const pace = new Pace(60);
  assert.equal(pace.pass(3_600_000), 60);
  pace.paused = true;
  assert.equal(pace.pass(500), 0);
});

test('a day taken back to any checkpoint and played on with the same orders gives the same tape', () => {
  const live = lived('rewind'), inputs = live.inputs(), saved = live.checkpoints();
  assert.deepEqual(saved, Array.from({ length: Math.ceil(DAY_TICKS / CHECKPOINT_EVERY) }, (_, i) => i * CHECKPOINT_EVERY));
  for (const at of [...saved, 1, 901, 7777, HOURS.closing.opens + 30, DAY_TICKS]) {
    const back = live.fork(at);
    assert.equal(back.view.tick, at);
    assert.deepEqual(back.inputs(), inputs.filter((i) => i.tick < at));
    for (const { tick, input } of inputs) if (tick >= at) { back.step(tick - back.view.tick); back.submit(input); }
    back.step(DAY_TICKS);
    assert.equal(back.hash(), live.hash(), `from tick ${at}`);
    assert.deepEqual([back.view.orders(), back.checkpoints()], [live.view.orders(), live.checkpoints()]);
  }
});

test('two ways on from one moment do not touch each other', () => {
  const m = some('fork'); m.step(3000);
  const same = m.fork(), other = m.fork();
  other.submit(buy(20_000)); other.step(500);
  const alone = some('fork'); alone.step(3500);
  m.step(500); same.step(500);
  assert.deepEqual([m.hash(), same.hash()], [alone.hash(), alone.hash()]);
  assert.notEqual(other.hash(), alone.hash());
  assert.throws(() => m.fork(m.view.tick + 1), RangeError);
});

test('a day’s state holds no functions, and says so if one gets in', () => {
  assert.throws(() => copyState({ deep: [{ f: () => 1 }] }), TypeError);
});

test('another seed is another day, and so is another date', () => {
  const run = (seed: string, date: string) => { const m = makeDay(day(seed, date), { companies: SOME }); m.step(1500); return m.hash(); };
  assert.equal(new Set([run('one', '2026-12-24'), run('two', '2026-12-24'), run('one', '2026-12-28')]).size, 3);
});

test('a day from another ruleset is refused, not replayed as something else', () => {
  assert.throws(() => openDay({ ...day('x'), ruleset: RULESET + 1 }), RulesetError);
  assert.throws(() => openDay(day('x', '2026-02-30')), RangeError);
});

test('inputs the market could not act on are stopped', () => {
  const m = some('bad');
  for (const bad of [buy(0), buy(1.5), buy(NaN), buy(10, { kind: 'limit' }), buy(10, { kind: 'limit', px: 100.5 }), buy(10, { ticker: 'WIPRO' }), buy(10, { side: 'both' }), buy(10, { kind: 'iceberg' }), buy(10, { shows: 11 }),
    { type: 'change', orderId: 1, qty: 0 }, { type: 'cancel', orderId: '1' }, { type: 'pump' }] as Input[])
    assert.throws(() => m.submit(bad), RangeError);
  assert.equal(m.inputs().length, 0);
  assert.throws(() => openDay(day('bad'), [{ id: 2, tick: 5, input: buy(1) }, { id: 1, tick: 6, input: buy(1) }]), RangeError);
  assert.throws(() => openDay(day('bad'), [{ id: 1, tick: 5, input: buy(1) }, { id: 2, tick: 4, input: buy(1) }]), RangeError);
});

test('the visitor’s orders can be followed, changed and taken back', () => {
  const m = some('orders');
  m.step(HOURS.opens + 100);
  const { bid } = m.view.quote('RELIANCE'), at = m.view.tick;
  m.submit(buy(200)); m.submit(buy(100, { kind: 'limit', px: bid - 5000 })); m.submit(buy(100, { side: 'sell', kind: 'stop', stopPx: bid - 9000 })); m.step(1);
  assert.deepEqual(m.view.orders().map((o) => [o.id, o.state, o.filled, o.left]), [[1, 'filled', 200, 0], [2, 'resting', 0, 100], [3, 'waiting', 0, 100]]);
  assert.ok(m.view.fills(0).every((f) => f.orderId === 1 && f.tick === at) && m.view.fills(0).reduce((a, f) => a + f.qty, 0) === 200);
  assert.ok(m.view.trades('RELIANCE', at).some((t) => t.buyer === 0));
  m.submit({ type: 'change', orderId: 2, qty: 60, px: bid - 6000 }); m.submit({ type: 'change', orderId: 3, stopPx: bid - 8000 }); m.submit({ type: 'change', orderId: 1, qty: 5 }); m.submit({ type: 'cancel', orderId: 99 }); m.step(1);
  assert.deepEqual(m.view.orders().slice(1).map((o) => [o.left, o.input.px, o.input.stopPx]), [[60, bid - 6000, undefined], [100, undefined, bid - 8000]]);
  m.submit({ type: 'cancel', orderId: 2 }); m.step(1);
  assert.deepEqual([m.view.orders()[1]!.state, m.view.orders()[1]!.why], ['cancelled', 'asked']);
  const now = send(m, buy(1_000_000, { kind: 'limit', px: m.view.quote('RELIANCE').ask, now: true }));
  assert.ok(now.state === 'cancelled' && now.why === 'unfilled' && now.filled > 0);
});

test('cash and shares are conserved, and every book stays uncrossed and is almost always quoted while it trades', () => {
  for (const seed of ['sound-1', 'sound-2', 'sound-3']) {
    const m = some(seed), { instruments } = m.view;
    m.step(HOURS.opens + 1);
    // A rush of news or a run of stops can sweep one side for a second, and the makers are back with the next.
    let looks = 0, swept = 0;
    while (m.view.phase === 'trading') {
      for (const { id, tick } of instruments) { const q = m.view.quote(id); looks++; if (!q.bid || !q.ask) swept++; else assert.ok(q.bid > 0 && q.ask > q.bid && (q.ask - q.bid) % tick === 0); }
      m.step(1);
    }
    assert.ok(swept < 0.001 * looks, `${swept} of ${looks}`);
    m.step(DAY_TICKS);
    const { cash, shares } = hidden(m).holdings();
    assert.equal(cash.reduce((a, b) => a + b, 0), 0);
    for (const s of shares) assert.equal(s.reduce((a, b) => a + b, 0), 0);
    for (const { id } of instruments) {
      const q = m.view.quote(id), trades = m.view.trades(id, 0);
      assert.deepEqual([q.volume, q.value, q.high, q.low, q.open], [trades.reduce((a, t) => a + t.qty, 0), trades.reduce((a, t) => a + t.px * t.qty, 0), trades.reduce((a, t) => Math.max(a, t.px), 0), trades.reduce((a, t) => Math.min(a, t.px), Infinity), trades[0]!.px]);
    }
  }
});

test('buying a lot and selling it straight back loses money', () => {
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const m = some(`round-${i}`); m.step(HOURS.opens + 600);
    m.submit(buy(5000)); m.step(1); m.submit(buy(5000, { side: 'sell' })); m.step(1);
    total += m.view.fills(0).reduce((a, f) => a + (f.side === 'buy' ? -1 : 1) * f.px * f.qty, 0);
  }
  assert.ok(total < 0, `gained ${total / 100}`);
});

test('the view hands out copies, and says nothing of what a share is worth', () => {
  const m = some('view'); m.step(HOURS.opens + 50); m.submit(buy(10)); m.step(1);
  const before = JSON.stringify([m.view.orders(), m.view.fills(0), m.inputs(), m.view.depth('ITC', 'bids', 5)]);
  (m.view.fills(0) as unknown[]).length = 0; m.view.orders()[0]!.input.qty = 5; (m.inputs()[0]!.input as { qty: number }).qty = 5; m.view.depth('ITC', 'bids', 5)[0]!.qty = 1;
  assert.equal(JSON.stringify([m.view.orders(), m.view.fills(0), m.inputs(), m.view.depth('ITC', 'bids', 5)]), before);
  assert.deepEqual(Object.keys(m.view).sort(), ['cues', 'date', 'depth', 'evening', 'fills', 'flags', 'headlines', 'indexMove', 'instruments', 'orders', 'phase', 'quote', 'results', 'taking', 'tick', 'traders', 'trades', 'trust']);
  assert.deepEqual(Object.keys(m.view.instruments[0]!).sort(), ['id', 'industry', 'name', 'previousClose', 'tick']);
});

test('all fifty companies trade a morning, and a ghost of what has just happened is ready at once', () => {
  const m = openDay(day('fifty')); m.step(HOURS.opens + 300);
  assert.equal(m.view.instruments.length, 50);
  assert.ok(m.view.instruments.every(({ id }) => m.view.quote(id).volume > 0));
  m.submit(buy(100));
  const start = performance.now(), ghost = openGhost(m, () => true), took = performance.now() - start;
  assert.ok(took < 500, `${took} ms`);
  m.step(60); ghost.step(60);
  assert.notEqual(ghost.hash(), m.hash());
  assert.equal(ghost.view.quote('TITAN').last, m.view.quote('TITAN').last, 'only the company traded in differs');
});

test('the market core stays inside its 80 KB budget', async () => {
  const out = await build({ entryPoints: [new URL('../src/index.ts', import.meta.url).pathname], bundle: true, minify: true, write: false, format: 'esm' });
  const size = gzipSync(out.outputFiles[0]!.contents).length;
  assert.ok(size < 80 * 1024, `${size} bytes`);
});
