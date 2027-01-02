import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Way } from '../src/units.ts';
import { DayState, makeDay } from '../src/day.ts';
import { DAY_TICKS, HOURS, RULESET, type DaySettings, type Input, type Market } from '../src/index.ts';
import { tickAt } from '../src/rulebook.ts';

const settings = (seed: string): DaySettings => ({ ruleset: RULESET, seed, date: '2026-12-24', wire: 'normal' });
const day = (seed: string, companies = ['RELIANCE', 'TITAN', 'ITC']): Market => makeDay(settings(seed), { companies });
const order = (more: object): Input => ({ type: 'order', ticker: 'RELIANCE', side: 'buy', kind: 'market', qty: 10, ...more }) as Input;
const last = (m: Market) => { const o = m.view.orders().at(-1)!; return [o.state, o.why]; };

test('the day goes through its sessions at the exchange’s hours', () => {
  const m = day('hours'), seen: string[] = [];
  let was = '';
  while (m.view.tick < DAY_TICKS) {
    m.step(1);
    const now = `${m.view.phase}, ${m.view.taking}`;
    if (now !== was) seen.push(now);
    was = now;
    if (now === 'trading, all') m.step(HOURS.closes - m.view.tick);
  }
  assert.deepEqual(seen, ['pre-open, all', 'pre-open, limits', 'pre-open, nothing', 'trading, all', 'closing, nothing', 'closing, all', 'closing, limits', 'closing, nothing', 'after, nothing']);
});

test('orders stop at a moment nobody can know, inside the last two minutes', () => {
  const stops = Array.from({ length: 12 }, (_, i) => { const m = day(`stop-${i}`, ['ITC']); m.step(HOURS.preOpen.limitOnly + 1); while (m.view.taking === 'limits') m.step(1); return m.view.tick - 1; });
  assert.ok(new Set(stops).size > 6 && stops.every((t) => t >= HOURS.preOpen.closesFrom && t < HOURS.preOpen.closesBy), String(stops));
});

test('each auction trades once, at the price it showed, and the day opens and closes there', () => {
  for (let i = 0; i < 4; i++) {
    const m = day(`auction-${i}`), ids = m.view.instruments.map((x) => x.id);
    for (const [at, auction] of [[HOURS.preOpen.matches, 'open'], [HOURS.closing.matches, 'close']] as const) {
      m.step(at - m.view.tick);
      const expected = ids.map((id) => m.view.quote(id).auction!);
      m.step(1);
      ids.forEach((id, k) => {
        const trades = m.view.trades(id, at), { px, qty } = expected[k]!;
        assert.ok(qty > 0 && trades.every((t) => t.px === px && t.side === 'cross' && t.tick === at));
        assert.equal(trades.reduce((a, t) => a + t.qty, 0), qty);
        assert.equal(m.view.quote(id)[auction], px);
      });
      // Nothing trades between the auction and the open.
      if (auction === 'open') { m.step(HOURS.opens - m.view.tick); for (const id of ids) assert.equal(m.view.trades(id, at + 1).length, 0); }
    }
    for (const id of ids) assert.deepEqual([m.view.quote(id).bid, m.view.quote(id).ask], [0, 0], 'nothing is left in the books');
  }
});

test('the closing auction is held around the average of the last quarter of an hour, inside three percent', () => {
  const m = day('close');
  m.step(HOURS.closing.opens + 1);
  for (const { id, tick } of m.view.instruments) {
    const window = m.view.trades(id, HOURS.reference.from).filter((t) => t.tick < HOURS.reference.to), q = m.view.quote(id);
    const average = window.reduce((a, t) => a + t.px * t.qty, 0) / window.reduce((a, t) => a + t.qty, 0);
    assert.equal(q.auction!.reference, Math.round(average / tick) * tick);
    assert.ok(q.bandLow >= average * 0.97 - tick && q.bandHigh <= average * 1.03 + tick && q.bandHigh - q.bandLow > average * 0.059);
  }
});

test('what a session will not take is refused, with the reason', () => {
  const m = day('refused');
  m.submit(order({})); m.submit(order({ kind: 'stop', stopPx: 140_000 })); m.step(1);
  assert.deepEqual(last(m), ['refused', 'auction']);
  assert.equal(m.view.orders()[0]!.state, 'held');
  m.step(HOURS.preOpen.limitOnly - m.view.tick);
  m.submit(order({})); m.step(1);
  assert.deepEqual(last(m), ['refused', 'limits only']);
  m.submit({ type: 'cancel', orderId: 1 }); m.step(1);
  assert.equal(m.view.orders()[0]!.state, 'held', 'a market order stands once the auction takes only limits');
  m.step(HOURS.preOpen.matches - 1 - m.view.tick);
  m.submit(order({ kind: 'limit', px: 138_000 })); m.step(1);
  assert.deepEqual(last(m), ['refused', 'closed']);
  m.step(HOURS.opens - m.view.tick);
  const { bandHigh } = m.view.quote('RELIANCE');
  for (const [more, why] of [[{ kind: 'limit', px: 138_003 }, 'tick'], [{ kind: 'limit', px: bandHigh + 10 }, 'band'], [{ shows: 5 }, 'shown']] as const) { m.submit(order(more)); m.step(1); assert.deepEqual(last(m), ['refused', why]); }
  m.step(DAY_TICKS);
  assert.throws(() => m.submit(order({})), /over/);
});

/** An empty market in which the test trades both sides itself. */
function empty(companies: string[]) {
  const state = new DayState(settings('empty'), { crowd: null, companies }), run = (to: number) => { while (state.tick < to) state.act(); };
  let owner = 0;
  const trade = (i: number, px: number, way: Way = 1) => {
    const book = state.books[i]!, a = 1 + owner++ % 12, b = 13 + owner % 12;
    book.submit({ owner: a, way: way === 1 ? -1 : 1, kind: 'limit', qty: 5, px });
    book.submit({ owner: b, way, kind: 'market', qty: 5 });
  };
  return { state, run, trade };
}

test('a stock’s band moves after fifty trades at its edge from ten hands a side, and a wait', () => {
  const { state, run, trade } = empty(['TMPV', 'HDFCBANK']), book = state.books[0]!, { close } = state.listed[0]!;
  run(tickAt('10:00'));
  const { low, high } = book, outside = book.submit({ owner: 40, way: 1, kind: 'limit', qty: 5, px: low });
  for (let i = 0; i < 49; i++) trade(0, high);
  run(tickAt('10:30'));
  assert.equal(book.high, high, 'forty-nine are not enough');
  trade(0, high);
  run(tickAt('10:45'));
  assert.equal(book.high, high, 'it waits a quarter of an hour');
  run(tickAt('10:45') + 1);
  assert.ok(Math.abs(book.high - high - close * 0.05) <= book.tick && book.low - low === book.high - high);
  assert.deepEqual([outside.state, outside.ended], ['cancelled', 'band'], 'the other side moves too');
  // The next band asks for the same again.
  for (let i = 0; i < 60; i++) trade(0, book.high);
  run(tickAt('11:01'));
  assert.ok(Math.abs(book.high - high - close * 0.1) <= 2 * book.tick);
});

test('one company that is run alone beside a whole market does not stop it', () => {
  const phase = (whole: boolean) => { const state = new DayState(settings('empty'), { crowd: null, companies: ['RELIANCE'], whole }), book = state.books[0]!, { close, tick } = state.listed[0]!, px = Math.floor(close * 0.88 / tick) * tick; while (state.tick < tickAt('10:00')) state.act(); book.setBand(Math.floor(close * 0.7 / tick) * tick, book.high); book.submit({ owner: 1, way: 1, kind: 'limit', qty: 5, px }); book.submit({ owner: 13, way: -1, kind: 'market', qty: 5 }); state.act(); state.act(); return [state.exchange.phase, Math.round(state.exchange.move * 1000) / 1000] as const; };
  assert.deepEqual(phase(false), ['halt', -0.12]);
  const [then, move] = phase(true);
  assert.equal(then, 'trading');
  assert.ok(move < 0 && move > -0.02, `${move}`);
});

test('the whole market halts when the index has moved a tenth, and opens again through an auction', () => {
  const { state, run, trade } = empty(['RELIANCE']), book = state.books[0]!, { close, tick } = state.listed[0]!, under = (share: number) => Math.floor(close * share / tick) * tick;
  run(tickAt('10:00'));
  // The band's ends are on the tick inside a tenth, so one company alone cannot fall the whole tenth until it moves.
  book.setBand(under(0.7), book.high);
  const waiting = book.submit({ owner: 40, way: -1, kind: 'limit', qty: 5, px: book.high });
  trade(0, under(0.9), -1);
  run(state.tick + 1);
  assert.equal(state.exchange.phase, 'halt');
  assert.deepEqual([waiting.ended, state.refuses(order({}) as never)], ['session', 'closed']);
  run(tickAt('10:45') + 1);
  assert.deepEqual([state.exchange.phase, book.phase, book.reference], ['pre-open', 'auction', book.last]);
  run(tickAt('11:00') + 1);
  assert.equal(state.exchange.phase, 'trading');
  // The same tenth does not halt it twice. Fifteen percent does, and for longer.
  run(tickAt('11:05'));
  assert.equal(state.exchange.phase, 'trading');
  trade(0, under(0.84), -1);
  run(tickAt('11:06'));
  assert.equal(state.exchange.phase, 'halt');
  run(tickAt('13:05') + 1);
  assert.equal(state.exchange.phase, 'trading');
  trade(0, under(0.79), -1);
  const at = book.last;
  run(DAY_TICKS);
  assert.deepEqual([state.exchange.phase, state.exchange.figures[0]!.close], ['after', at], 'a fifth ends the day');
});
