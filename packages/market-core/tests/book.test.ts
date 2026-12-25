import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { Book, type Kind, type Order, type OrderSpec, type Tape } from '../src/book.ts';
import { Ledger } from '../src/ledger.ts';
import { stream } from '../src/random.ts';
import { SlowBook, type SlowTrade } from './slow-book.ts';

const setup = (last = 100, rules: { tick?: number; low?: number; high?: number } = {}) => {
  const trades: [number, number, number, number][] = [];
  const book = new Book(0, last, { traded: (_, px, qty, a, b) => { trades.push([px, qty, a.owner, b.owner]); } }, rules);
  const send = (owner: number, way: 1 | -1, kind: Kind, qty: number, px?: number, stopPx?: number, more: Partial<OrderSpec> = {}) =>
    book.submit({ owner, way, kind, qty, ...(px === undefined ? {} : { px }), ...(stopPx === undefined ? {} : { stopPx }), ...more });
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

test('a market order never rests, and neither does one that must trade at once', () => {
  const { book, send } = setup();
  assert.deepEqual([send(9, 1, 'market', 5)].map((o) => [o.state, o.ended]), [['cancelled', 'unfilled']]);
  send(1, -1, 'limit', 10, 101);
  const o = send(9, 1, 'limit', 25, 101, undefined, { now: true });
  assert.deepEqual([o.state, o.filled, o.ended, book.best(1), book.best(-1)], ['cancelled', 10, 'unfilled', 0, 0]);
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
  const { book, trades, send } = setup();
  send(1, 1, 'limit', 10, 99); send(2, 1, 'limit', 10, 98); send(3, 1, 'limit', 10, 95);
  const first = send(4, -1, 'stop', 10, undefined, 90), second = send(5, -1, 'stop-limit', 10, 97, 98);
  assert.equal(first.state, 'waiting');
  book.replace(first, 10, 0, 99);
  send(9, -1, 'market', 10);
  assert.deepEqual(trades, [[99, 10, 9, 1], [98, 10, 4, 2]]);
  assert.deepEqual([first.state, second.state], ['filled', 'resting']);
});

test('a part-hidden order shows a little at a time, and each part joins the back of the queue', () => {
  const { book, trades, send } = setup();
  send(1, -1, 'limit', 25, 101, undefined, { shows: 10 }); send(2, -1, 'limit', 10, 101);
  assert.deepEqual(book.depth(-1, 5), [{ px: 101, qty: 20, orders: 2 }]);
  send(9, 1, 'market', 32);
  assert.deepEqual(trades, [[101, 10, 9, 1], [101, 10, 9, 2], [101, 10, 9, 1], [101, 2, 9, 1]]);
  assert.equal(book.bestQty(-1), 3);
});

test('nobody trades with themselves: the resting order gives way, and in an auction the arriving one', () => {
  const { book, trades, send } = setup();
  const old = send(1, -1, 'limit', 10, 101); send(2, -1, 'limit', 10, 101);
  send(1, 1, 'market', 5);
  assert.deepEqual([old.state, old.ended, trades], ['cancelled', 'own order', [[101, 5, 1, 2]]]);
  book.startAuction(100);
  const buy = send(3, 1, 'limit', 10, 103), sell = send(3, -1, 'limit', 10, 103), above = send(3, -1, 'limit', 10, 104);
  assert.deepEqual([buy.state, sell.ended, above.state, send(3, -1, 'market', 1).ended], ['resting', 'own order', 'resting', 'own order']);
});

test('prices keep to the tick and the band, and a market order goes no further than the band', () => {
  const { book, trades, send } = setup(1000, { tick: 5, low: 900, high: 1100 });
  const why = (spec: Partial<OrderSpec>) => book.refuses({ kind: 'limit', qty: 1, ...spec });
  assert.deepEqual([why({ px: 1003 }), why({ px: 895 }), why({ px: 1105 }), why({ px: 1100 }), why({ kind: 'stop', stopPx: 1102 }), why({ px: 1000.5 }), why({})], ['tick', 'band', 'band', undefined, 'tick', 'price', 'price']);
  assert.deepEqual([why({ qty: 0, px: 1000 }), why({ qty: 1.5, px: 1000 }), why({ px: 1000, shows: 2 }), why({ kind: 'market', shows: 1 })], ['size', 'size', 'shown', 'shown']);
  assert.throws(() => send(1, 1, 'limit', 1, 1003), RangeError);
  const near = send(1, -1, 'limit', 10, 1005), far = send(2, -1, 'limit', 10, 1100), stop = send(3, 1, 'stop', 10, undefined, 1100);
  book.setBand(900, 1050);
  assert.deepEqual([near.state, far.ended, stop.ended, send(9, 1, 'market', 50).filled], ['resting', 'band', 'band', 10]);
  assert.equal(trades.length, 1);
});

test('an auction trades at one price, market orders first, and carries the rest at that price', () => {
  const { book, trades, send } = setup(100);
  book.startAuction(100);
  assert.equal(book.refuses({ kind: 'stop', qty: 1, stopPx: 101 }), 'auction');
  send(1, 1, 'limit', 10, 104); send(2, 1, 'limit', 10, 102); send(3, -1, 'limit', 15, 101);
  const sell = send(4, -1, 'market', 3), buy = send(5, 1, 'market', 6);
  assert.equal(trades.length, 0);
  assert.deepEqual([sell.state, book.indicative()], ['held', { px: 101, qty: 18, left: 8 }]);
  book.uncross('carry');
  assert.ok(trades.every((t) => t[0] === 101));
  assert.deepEqual(trades.map((t) => t[2]), [5, 5, 1, 2]);
  assert.deepEqual([sell.state, buy.state, book.last, book.best(1), book.bestQty(1), book.best(-1)], ['filled', 'filled', 101, 102, 8, 0]);
  // With market orders alone, the reference price is the price.
  const lone = setup(100);
  lone.book.startAuction(98);
  const left = [lone.send(1, 1, 'market', 10), lone.send(2, -1, 'market', 4)][0]!;
  assert.deepEqual(lone.book.uncross('carry'), { px: 98, qty: 4, left: 6 });
  assert.deepEqual([left.state, left.px, left.kind], ['resting', 98, 'limit']);
  lone.book.startAuction(98); lone.book.uncross('cancel');
  assert.deepEqual([left.state, left.ended, lone.book.best(1)], ['cancelled', 'unfilled', 0]);
});

test('an auction cancels what cannot wait in one, and a shut book takes nothing', () => {
  const { book, send } = setup(100);
  const hidden = send(1, 1, 'limit', 10, 98, undefined, { shows: 2 }), stop = send(2, 1, 'stop', 10, undefined, 105), plain = send(3, 1, 'limit', 10, 97), low = send(4, 1, 'limit', 10, 90);
  book.startAuction(100, 97, 103);
  assert.deepEqual([hidden, stop, plain, low].map((o) => o.ended), ['session', 'session', '', 'band']);
  book.uncross('carry'); book.shut();
  assert.equal(book.refuses({ kind: 'market', qty: 1 }), 'shut');
});

// Every trade of the fast book against the slow one. fast-check shrinks a failure to its shortest run of orders.
const px = fc.integer({ min: 44, max: 56 }).map((n) => n * 2), qty = fc.integer({ min: 1, max: 40 }), way = fc.constantFrom(1 as const, -1 as const), owner = fc.integer({ min: 0, max: 5 });
const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ do: fc.constant('limit' as const), way, qty, px, owner }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('limit' as const), way, qty, px, owner, now: fc.constant(true) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('limit' as const), way, qty: qty.map((q) => q + 5), px, owner, shows: fc.integer({ min: 1, max: 5 }) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('market' as const), way, qty, owner }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stop' as const), way, qty, stopPx: px, owner }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stop-limit' as const), way, qty, px, stopPx: px, owner }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('cancel' as const), pick: fc.nat() }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('replace' as const), pick: fc.nat(), qty, px, stopPx: px }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('band' as const), low: fc.integer({ min: 40, max: 48 }), high: fc.integer({ min: 52, max: 60 }) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('auction' as const), ends: fc.constantFrom('carry' as const, 'cancel' as const) }) },
);

test('the book agrees with a slow and simple one on every trade', async () => {
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 120, size: 'max' }), (steps) => {
    const ids = new Map<Order, number>(), orders: Order[] = [], trades: SlowTrade[] = [], slow = new SlowBook(100, 2, 80, 120);
    let fresh: Order | undefined;
    // An order can trade before submit has returned it, so one that has no number yet is the one being sent.
    const idOf = (o: Order): number => ids.get(o) ?? (fresh = o, orders.length);
    const book = new Book(0, 100, { traded: (_, p, q, a, b) => { trades.push({ px: p, qty: q, a: idOf(a), b: idOf(b) }); } }, { tick: 2, low: 80, high: 120 });
    for (const s of steps) {
      if (s.do === 'cancel') { const o = orders[s.pick % (orders.length || 1)]; if (o) { book.cancel(o); slow.cancel(ids.get(o)!); } }
      else if (s.do === 'replace') {
        const o = orders[s.pick % (orders.length || 1)];
        if (o) {
          const [at, stopAt] = [o.px ? s.px : 0, o.state === 'waiting' ? s.stopPx : o.stopPx];
          try { book.replace(o, s.qty, at, stopAt); } catch (e) { assert.ok(e instanceof RangeError); }
          slow.replace(ids.get(o)!, s.qty, at, stopAt);
        }
      } else if (s.do === 'band') { book.setBand(s.low * 2, s.high * 2); slow.setBand(s.low * 2, s.high * 2); }
      else if (s.do === 'auction') {
        if (book.phase === 'auction') assert.deepEqual(book.uncross(s.ends), slow.uncross(s.ends));
        else { const at = Math.max(book.low, Math.min(book.high, book.last)); book.startAuction(at); slow.startAuction(at, book.low, book.high); }
      } else {
        const { do: kind, ...rest } = s, spec: OrderSpec = { kind, ...rest };
        assert.equal(book.refuses(spec) !== undefined, slow.refuses(spec));
        if (book.refuses(spec)) continue;
        fresh = undefined;
        const o = book.submit(spec);
        assert.ok(fresh === undefined || fresh === o);
        ids.set(o, orders.length); slow.submit(orders.length, spec); orders.push(o);
      }
      if (book.phase === 'auction') assert.deepEqual(book.indicative(), slow.indicative());
      assert.deepEqual(trades, slow.trades);
      for (const w of [1, -1] as const) assert.deepEqual([book.best(w), book.bestQty(w)],
        [slow.side(w)[0]?.px ?? 0, slow.side(w).filter((o) => o.px === slow.side(w)[0]!.px).reduce((n, o) => n + o.shown, 0)]);
      assert.equal(orders.filter((o) => ['resting', 'waiting', 'held'].includes(o.state)).length, slow.live.length);
    }
  }), { numRuns: 6000, seed: 1 });
});

test('on a million random orders the book never crosses or leaves its band, conserves cash and shares, and fills earlier orders first', () => {
  const owners = 50, tick = 5, ledger = new Ledger(owners, 1), s = stream('a million orders');
  let trades = 0, volume = 0, lastMaker: Order | undefined, sameTaker: Order | undefined, lastSeq = -1;
  const count = { now: 0, hidden: 0, own: 0, band: 0, auction: 0 };
  const tape: Tape = { traded(at, p, q, taker, maker, auction) {
    trades++; volume += q;
    assert.ok(p % tick === 0 && p >= at.low && p <= at.high && taker.owner !== maker.owner);
    const [buyer, seller] = auction || taker.way === 1 ? [taker, maker] : [maker, taker];
    ledger.trade(0, p, q, buyer.owner, seller.owner);
    if (auction) { count.auction++; return; }
    assert.equal(p, maker.px);
    // Within one incoming order, prices only get worse, and time only goes forward at a price.
    if (sameTaker === taker && lastMaker) {
      assert.ok((p - lastMaker.px) * taker.way >= 0);
      // A part-hidden order has already taken its next place in the queue. The slow book checks that one.
      if (p === lastMaker.px && !maker.shows) assert.ok(maker.seq > lastSeq);
    }
    lastSeq = !maker.shows ? maker.seq : sameTaker === taker && p === lastMaker?.px ? lastSeq : -1;
    sameTaker = taker; lastMaker = maker;
  } };
  const book = new Book(0, 50_000, tape, { tick, low: 45_000, high: 55_000 }), live: Order[] = [];
  let wrong = '';
  for (let i = 0; i < 1_000_000; i++) {
    const r = s.next(), owner = s.below(owners), w = s.next() < 0.5 ? 1 : -1, q = 1 + s.below(500), near = book.last + tick * (s.below(41) - 20), shut = book.phase === 'auction';
    const inside = (p: number) => Math.max(book.low, Math.min(book.high, p)), px = inside(near), stopPx = inside(near - w * tick * s.below(5));
    if (r < 0.42) live.push(book.submit({ owner, way: w, kind: 'limit', qty: q, px }));
    else if (r < 0.46 && !shut) { count.now++; book.submit({ owner, way: w, kind: 'limit', qty: q, px, now: true }); }
    else if (r < 0.5 && !shut) { count.hidden++; live.push(book.submit({ owner, way: w, kind: 'limit', qty: q, px, shows: Math.ceil(q / 10) })); }
    else if (r < 0.68) book.submit({ owner, way: w, kind: 'market', qty: q });
    else if (r < 0.74 && !shut) live.push(book.submit({ owner, way: w, kind: 'stop', qty: q, stopPx: px }));
    else if (r < 0.8 && !shut) live.push(book.submit({ owner, way: w, kind: 'stop-limit', qty: q, px, stopPx }));
    else if (live.length) {
      const at = s.below(live.length), o = live[at]!;
      if (o.ended === 'own order') count.own++;
      if (r < 0.93 || o.state === 'filled' || o.state === 'cancelled') { book.cancel(o); live[at] = live[live.length - 1]!; live.pop(); }
      else if (!shut || o.state === 'resting') book.replace(o, q, o.px ? px : 0, o.state === 'waiting' ? stopPx : o.stopPx && inside(o.stopPx));
    }
    if (i % 5000 === 4000) book.startAuction(book.last);
    if (i % 5000 === 4050) book.uncross(i % 10_000 === 4050 ? 'carry' : 'cancel');
    if (i % 7000 === 6000) { count.band++; const mid = Math.round(book.last / tick) * tick; book.setBand(mid - 40 * tick, mid + 40 * tick); }
    if (book.phase === 'open' && book.best(1) && book.best(-1) && book.best(1) >= book.best(-1)) wrong ||= `crossed at order ${i}: ${book.best(1)} and ${book.best(-1)}`;
    if ((book.best(1) && book.best(1) > book.high) || (book.best(-1) && book.best(-1) < book.low)) wrong ||= `out of its band at order ${i}`;
    assert.equal(wrong, '');
  }
  assert.ok(trades > 300_000 && Math.min(...Object.values(count)) > 100, `only ${trades} trades, with ${JSON.stringify(count)}`);
  assert.equal(ledger.cash.reduce((a, b) => a + b, 0), 0);
  assert.equal(ledger.holdings(0).reduce((a, b) => a + b, 0), 0);
  assert.ok(Number.isSafeInteger(volume) && ledger.cash.every(Number.isSafeInteger));
});
