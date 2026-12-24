import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { Book, type Kind, type Order, type OrderSpec } from '../src/book.ts';
import { Ledger } from '../src/ledger.ts';
import { stream } from '../src/random.ts';
import { SlowBook, type SlowTrade } from './slow-book.ts';

const setup = (last = 100) => {
  const trades: [number, number, number, number][] = [];
  const book = new Book(last, (px, qty, a, b) => trades.push([px, qty, a.owner, b.owner]));
  const send = (owner: number, way: 1 | -1, kind: Kind, qty: number, px?: number, stopPx?: number) =>
    book.submit({ owner, way, kind, qty, ...(px === undefined ? {} : { px }), ...(stopPx === undefined ? {} : { stopPx }) });
  return { book, trades, send };
};

test('a better price fills first, then an earlier order', () => {
  const { trades, send } = setup();
  send(1, -1, 'limit', 10, 102); send(2, -1, 'limit', 10, 101); send(3, -1, 'limit', 10, 101);
  send(9, 1, 'market', 25);
  assert.deepEqual(trades, [[101, 10, 9, 2], [101, 10, 9, 3], [102, 5, 9, 1]]);
});

test('a limit order trades what it can and rests with the remainder', () => {
  const { book, trades, send } = setup();
  send(1, -1, 'limit', 10, 101);
  const o = send(9, 1, 'limit', 25, 101);
  assert.deepEqual(trades, [[101, 10, 9, 1]]);
  assert.deepEqual([o.state, o.qty, o.filled, book.best(1), book.bestQty(1), book.best(-1)], ['resting', 15, 10, 101, 15, 0]);
});

test('a market order never rests', () => {
  const { book, send } = setup();
  assert.equal(send(9, 1, 'market', 5).state, 'cancelled');
  assert.equal(book.best(1), 0);
});

test('making an order smaller keeps its place, and anything else loses it', () => {
  const { book, trades, send } = setup();
  const a = send(1, 1, 'limit', 10, 99), b = send(2, 1, 'limit', 10, 99);
  send(3, 1, 'limit', 10, 99);
  book.replace(a, 5, 99); book.replace(b, 12, 99);
  send(9, -1, 'market', 20);
  assert.deepEqual(trades.map((t) => t[3]), [1, 3, 2]);
});

test('a stop waits, triggers on a trade at its price, and can set off the next one', () => {
  const { trades, send } = setup();
  send(1, 1, 'limit', 10, 99); send(2, 1, 'limit', 10, 98); send(3, 1, 'limit', 10, 95);
  const first = send(4, -1, 'stop', 10, undefined, 99), second = send(5, -1, 'stop-limit', 10, 97, 98);
  assert.equal(first.state, 'waiting');
  send(9, -1, 'market', 10);
  assert.deepEqual(trades, [[99, 10, 9, 1], [98, 10, 4, 2]]);
  assert.deepEqual([first.state, second.state], ['filled', 'resting']);
});

test('a halt collects orders and reopens at one price', () => {
  const { book, trades, send } = setup();
  book.halt();
  send(1, 1, 'limit', 10, 104); send(2, 1, 'limit', 10, 102); send(3, -1, 'limit', 15, 101);
  const m = send(4, -1, 'market', 3);
  assert.equal(trades.length, 0);
  assert.deepEqual([m.state, book.indicative()], ['held', { px: 101, qty: 18 }]);
  book.reopen();
  assert.ok(trades.every((t) => t[0] === 101));
  assert.deepEqual([m.state, book.last, book.best(1), book.bestQty(1), book.best(-1)], ['filled', 101, 102, 2, 0]);
});

test('sizes and prices that are not whole are refused', () => {
  const { send } = setup();
  for (const f of [() => send(1, 1, 'limit', 1.5, 100), () => send(1, 1, 'limit', 1, 99.5), () => send(1, 1, 'limit', 0, 99), () => send(1, 1, 'limit', 1), () => send(1, 1, 'stop', 1)])
    assert.throws(f, RangeError);
});

// Every trade of the fast book against the slow one. fast-check shrinks a failure to its shortest run of orders.
const px = fc.integer({ min: 90, max: 110 }), qty = fc.integer({ min: 1, max: 40 }), way = fc.constantFrom(1 as const, -1 as const);
const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ do: fc.constant('limit' as const), way, qty, px }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('market' as const), way, qty }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stop' as const), way, qty, stopPx: px }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stop-limit' as const), way, qty, px, stopPx: px }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('cancel' as const), pick: fc.nat() }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('replace' as const), pick: fc.nat(), qty, px }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('halt' as const) }) },
);

test('the book agrees with a slow and simple one on every trade', async () => {
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 120 }), (steps) => {
    const ids = new Map<Order, number>(), orders: Order[] = [], trades: SlowTrade[] = [];
    // An order can trade before submit has returned it, so orders are told apart by owner here.
    const book = new Book(100, (p, q, a, b) => trades.push({ px: p, qty: q, a: a.owner, b: b.owner }));
    const slow = new SlowBook(100);
    for (const s of steps) {
      if (s.do === 'cancel') { const o = orders[s.pick % (orders.length || 1)]; if (o) { book.cancel(o); slow.cancel(ids.get(o)!); } }
      else if (s.do === 'replace') { const o = orders[s.pick % (orders.length || 1)]; if (o) { book.replace(o, s.qty, s.px); slow.replace(ids.get(o)!, s.qty, s.px); } }
      else if (s.do === 'halt') { if (book.halted) assert.deepEqual(book.reopen(), slow.reopen()); else { book.halt(); slow.halted = true; } }
      else {
        const { do: kind, ...rest } = s, spec: OrderSpec = { owner: orders.length, kind, ...rest }, o = book.submit(spec);
        ids.set(o, orders.length); slow.submit(orders.length, spec); orders.push(o);
      }
      if (book.halted) assert.deepEqual(book.indicative(), slow.indicative());
      assert.deepEqual(trades, slow.trades);
      for (const w of [1, -1] as const) assert.deepEqual([book.best(w), book.bestQty(w)],
        [slow.side(w)[0]?.px ?? 0, slow.side(w).filter((o) => o.px === slow.side(w)[0]!.px).reduce((n, o) => n + o.left, 0)]);
    }
  }), { numRuns: 6000, seed: 1 });
});

test('on a million random orders the book never crosses, conserves cash and shares, and fills earlier orders first', () => {
  const owners = 50, ledger = new Ledger(owners, 1), s = stream('a million orders');
  let trades = 0, volume = 0, lastMaker: Order | undefined, sameTaker: Order | undefined;
  const book = new Book(10000, (p, q, taker, maker, auction) => {
    trades++; volume += q;
    const [buyer, seller] = auction || taker.way === 1 ? [taker, maker] : [maker, taker];
    ledger.trade(0, p, q, buyer.owner, seller.owner);
    if (!auction) {
      assert.equal(p, maker.px);
      // Within one incoming order, prices only get worse, and time only goes forward at a price.
      if (sameTaker === taker && lastMaker) {
        assert.ok((p - lastMaker.px) * taker.way >= 0);
        if (p === lastMaker.px) assert.ok(maker.seq > lastMaker.seq || maker === lastMaker);
      }
      sameTaker = taker; lastMaker = maker;
    }
  });
  const live: Order[] = [];
  let lastState = '';
  for (let i = 0; i < 1_000_000; i++) {
    const r = s.next(), owner = s.below(owners), w = s.next() < 0.5 ? 1 : -1, q = 1 + s.below(500), near = book.last + s.below(41) - 20;
    if (r < 0.5) live.push(book.submit({ owner, way: w, kind: 'limit', qty: q, px: near }));
    else if (r < 0.68) book.submit({ owner, way: w, kind: 'market', qty: q });
    else if (r < 0.74) live.push(book.submit({ owner, way: w, kind: 'stop', qty: q, stopPx: near }));
    else if (r < 0.8) live.push(book.submit({ owner, way: w, kind: 'stop-limit', qty: q, px: near, stopPx: near - w * s.below(5) }));
    else if (live.length) {
      const at = s.below(live.length), o = live[at]!;
      if (r < 0.93) { book.cancel(o); live[at] = live[live.length - 1]!; live.pop(); }
      else book.replace(o, q, near);
    }
    if (i % 5000 === 4000) book.halt();
    if (i % 5000 === 4050) book.reopen();
    if (!book.halted && book.best(1) && book.best(-1) && book.best(1) >= book.best(-1)) lastState = `crossed at order ${i}: ${book.best(1)} and ${book.best(-1)}`;
    assert.equal(lastState, '');
  }
  assert.ok(trades > 300_000, `only ${trades} trades`);
  assert.equal(ledger.cash.reduce((a, b) => a + b, 0), 0);
  assert.equal(ledger.shares[0]!.reduce((a, b) => a + b, 0), 0);
  assert.ok(Number.isSafeInteger(volume) && ledger.cash.every(Number.isSafeInteger));
});
