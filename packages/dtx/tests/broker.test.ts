import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_TICKS, HOURS } from '@nepenthe/market-core';
import type { Ack, Done, OrderRequest } from '../src/contract/broker.ts';
import { chargesOn } from '../src/market/charges.ts';
import type { SimDesk } from '../src/market/desk.ts';
import { Holding, marginOf } from '../src/market/holding.ts';
import { rupees } from '../src/market/words.ts';
import { deskOf, order, trading } from './help.ts';

const rule = (a: Ack) => (a.ok ? 'taken' : a.refusal.rule), idOf = (a: Ack) => { assert.ok(a.ok, a.ok ? '' : a.refusal.says); return a.id; };
const shown = (d: SimDesk, id: number) => d.broker.account().orders.find((o) => o.id === id)!;
const send = (d: SimDesk, more: Partial<OrderRequest>) => { const id = idOf(d.broker.place(order(more))); d.run(1); return shown(d, id); };

test('the charges reproduce the plan’s worked example to the paisa', () => {
  const day = chargesOn([{ product: 'intraday', side: 'buy', value: 100 * 130_000 }, { product: 'intraday', side: 'sell', value: 100 * 131_000 }]);
  assert.deepEqual(day, { brokerage: 4000, tax: 3275, exchange: 801, regulator: 26, stamp: 390, gst: 869, total: 9361 });
  assert.equal(rupees(100 * 1000 - day.total), '₹906.39');
  // Three hundredths of a percent, until twenty rupees is less.
  assert.equal(chargesOn([{ product: 'intraday', side: 'buy', value: 1_000_000 }]).brokerage, 300);
  assert.deepEqual(chargesOn([{ product: 'delivery', side: 'sell', value: 10_000_000 }]), { brokerage: 0, tax: 10_000, exchange: 307, regulator: 10, stamp: 0, gst: 57, total: 10_374 });
});

test('a holding keeps its average, turns from long to short, and its profit adds up to the paisa', () => {
  const h = new Holding();
  h.fill('buy', 100, 3); h.fill('buy', 101, 4);
  assert.deepEqual([h.qty, h.cost, h.open(110)], [7, 704, 66]);
  h.fill('sell', 105, 2);
  assert.deepEqual([h.qty, h.cost + 2 * 105 - h.realised], [5, 704]);
  h.fill('sell', 103, 9);
  assert.deepEqual([h.qty, h.cost, h.open(100)], [-4, 412, 12]);
  h.fill('buy', 99, 4);
  assert.deepEqual([h.qty, h.cost, h.realised], [0, 0, 2 * 105 + 9 * 103 - 3 * 100 - 4 * 101 - 4 * 99]);
});

test('margin: intraday puts up a fifth of the worst case, closing needs nothing, and delivery is paid in full', () => {
  const flat = { qty: 0, cost: 0 }, long = { qty: 10, cost: 10_000 };
  assert.equal(marginOf('intraday', flat, [{ side: 'buy', qty: 10, px: 1000 }]), 2000);
  assert.equal(marginOf('intraday', flat, [{ side: 'buy', qty: 10, px: 1000 }, { side: 'sell', qty: 10, px: 1100 }]), 2200, 'only one of the two can go wrong');
  assert.equal(marginOf('intraday', long, [{ side: 'sell', qty: 10, px: 1100 }]), 2000);
  assert.equal(marginOf('intraday', long, [{ side: 'sell', qty: 30, px: 1000 }]), 4000, 'twenty of them open a short');
  assert.equal(marginOf('intraday', { qty: -10, cost: 10_000 }, [{ side: 'buy', qty: 4, px: 900 }, { side: 'sell', qty: 5, px: 1000 }]), 3000);
  assert.equal(marginOf('delivery', long, [{ side: 'buy', qty: 1, px: 1000 }, { side: 'sell', qty: 5, px: 1000 }]), 11_000);
});

test('every check refuses by the name of its rule, with the numbers', () => {
  const d = trading('checks'), { broker, feed } = d, i = feed.about.instruments.find((x) => x.id === 'RELIANCE')!, { last, bandHigh, bandLow } = feed.quote('RELIANCE'), is = (more: Partial<OrderRequest>) => rule(broker.place(order(more)));
  assert.equal(is({ instrument: 'NOBODY' }), 'instrument');
  assert.deepEqual([is({ qty: 0 }), is({ qty: 1.5 }), is({ qty: -5 })], ['size', 'size', 'size']);
  assert.deepEqual([is({ type: 'limit' }), is({ type: 'stop' }), is({ type: 'stop limit', trigger: last + i.tick })], ['price', 'price', 'price']);
  assert.equal(is({ type: 'limit', price: last + 1 }), 'tick');
  assert.deepEqual([is({ type: 'limit', price: bandHigh + i.tick }), is({ type: 'limit', price: bandLow - i.tick })], ['band', 'band']);
  assert.deepEqual([is({ type: 'stop', trigger: last - i.tick }), is({ type: 'stop', side: 'sell', trigger: last + i.tick })], ['price', 'price'], 'a stop waits on the far side of the price');
  assert.deepEqual([is({ type: 'limit', price: bandLow, shows: 9 }), is({ shows: 50 })], ['shown', 'shown']);
  assert.equal(is({ qty: 4000 }), 'margin');
  assert.deepEqual([is({ product: 'delivery', side: 'sell', qty: 1 }), is({ product: 'delivery', qty: 800 })], ['shares', 'margin']);
  const { refusal } = broker.margin([order({ qty: 4000 })]);
  assert.match(refusal!.says, /^This needs ₹[\d,.]+ more, and ₹10,00,000\.00 is free\.$/);
  assert.equal(broker.account().orders.length, 0, 'an order that fails a check never gets a number');
});

test('what the checks say an order needs is what it then holds back', () => {
  const d = trading('needs'), { broker, feed } = d, { bid } = feed.quote('ITC'), { tick } = feed.about.instruments.find((x) => x.id === 'ITC')!, far = bid - 200 * tick, ask = order({ instrument: 'ITC', type: 'limit', price: far, qty: 1000 });
  const before = broker.margin([ask]);
  assert.deepEqual([before.needs, before.free, before.refusal], [Math.ceil(far * 1000 / 5), 100_000_000, undefined]);
  const o = send(d, ask);
  assert.deepEqual([o.state, broker.account().funds.used], ['open', before.needs]);
  assert.equal(rule(broker.change(o.id, { qty: 2000, price: far - tick })), 'taken'); d.run(1);
  assert.deepEqual([shown(d, o.id).left, broker.account().funds.used], [2000, Math.ceil((far - tick) * 2000 / 5)]);
  broker.cancel(o.id); d.run(1);
  assert.deepEqual([shown(d, o.id).state, shown(d, o.id).why, broker.account().funds.used], ['cancelled', undefined, 0]);
  assert.deepEqual([rule(broker.cancel(o.id)), rule(broker.change(99, {}))], ['gone', 'gone']);
});

test('an order goes through its states, and the account is its fills', () => {
  const d = trading('states'), { broker } = d, id = idOf(broker.place(order({ qty: 200 })));
  assert.equal(shown(d, id).state, 'sent');
  d.run(1);
  const bought = shown(d, id), { fills, positions: [p], funds } = broker.account(), value = fills.reduce((a, f) => a + f.px * f.qty, 0);
  assert.deepEqual([bought.state, bought.filled, bought.average], ['filled', 200, value / 200]);
  assert.deepEqual([p!.qty, p!.average, p!.open, p!.margin], [200, value / 200, 200 * p!.last - value, Math.ceil(value / 5)]);
  assert.equal(funds.charges.total, chargesOn([{ product: 'intraday', side: 'buy', value }]).total);
  assert.equal(funds.worth, 100_000_000 + p!.open - funds.charges.total);
  assert.equal(funds.free, 100_000_000 - funds.charges.total - p!.margin + Math.min(0, p!.open));
  // A stop waits, and a sale of what is held needs no margin.
  const { tick } = d.feed.about.instruments.find((x) => x.id === 'RELIANCE')!, stop = send(d, { side: 'sell', type: 'stop', trigger: Math.floor(p!.last * 0.98 / tick) * tick, qty: 200 });
  assert.deepEqual([stop.state, broker.account().funds.used], ['waiting', p!.margin]);
  broker.cancel(stop.id);
  const sold = send(d, { side: 'sell', qty: 200 }), after = broker.account();
  assert.equal(sold.state, 'filled');
  assert.deepEqual([after.positions[0]!.qty, after.positions[0]!.average, after.funds.used], [0, 0, 0]);
  assert.equal(after.funds.worth, 100_000_000 + after.positions[0]!.realised - after.funds.charges.total);
});

test('delivery is paid for, and only what is held can be sold', () => {
  const d = trading('delivery'), { broker } = d, got = send(d, { product: 'delivery', instrument: 'TITAN', qty: 20 }), { positions: [p], funds } = broker.account();
  assert.deepEqual([got.state, p!.product, funds.used], ['filled', 'delivery', Math.round(got.average * 20)]);
  const { last } = d.feed.quote('TITAN'), { tick } = d.feed.about.instruments.find((x) => x.id === 'TITAN')!, far = (Math.floor(last * 1.05 / tick)) * tick;
  assert.equal(send(d, { product: 'delivery', instrument: 'TITAN', side: 'sell', type: 'limit', price: far, qty: 15 }).state, 'open');
  assert.equal(rule(broker.place(order({ product: 'delivery', instrument: 'TITAN', side: 'sell', qty: 6 }))), 'shares', 'fifteen are already on offer');
  assert.equal(rule(broker.place(order({ product: 'delivery', instrument: 'TITAN', side: 'sell', qty: 5 }))), 'taken');
  assert.equal(rule(broker.place(order({ product: 'intraday', instrument: 'TITAN', side: 'sell', qty: 6 }))), 'taken', 'the same company can be sold short intraday');
});

test('an order over the freeze limit is cut into parts and stays one order', () => {
  const d = trading('freeze', 10_000_000_000_00), id = idOf(d.broker.place(order({ type: 'limit', price: d.feed.quote('RELIANCE').bandLow, qty: 45_000 }))); d.run(1);
  assert.deepEqual(d.market.view.orders().map((o) => o.input.qty), [20_000, 20_000, 5_000]);
  assert.deepEqual([d.broker.account().orders.length, shown(d, id).left], [1, 45_000]);
  assert.equal(rule(d.broker.change(id, { qty: 40_000 })), 'size');
  d.broker.cancel(id); d.run(1);
  assert.deepEqual([shown(d, id).state, shown(d, id).left], ['cancelled', 0]);
});

test('the auctions take what the exchange takes, and nothing trades before they match', () => {
  const d = deskOf('auction'), { broker } = d;
  d.run(60);
  assert.equal(send(d, {}).state, 'held');
  assert.equal(rule(broker.place(order({ type: 'stop', trigger: d.feed.quote('RELIANCE').bandHigh }))), 'auction');
  // The very second it stops taking market orders, the exchange itself says so.
  d.run(HOURS.preOpen.limitOnly - d.market.view.tick);
  const late = send(d, {});
  assert.deepEqual([late.state, late.why?.rule], ['refused', 'auction']);
  assert.equal(rule(broker.place(order())), 'auction');
  d.run(HOURS.preOpen.matches - d.market.view.tick);
  assert.deepEqual([rule(broker.place(order())), broker.account().fills], ['session', []]);
  d.run(1);
  assert.equal(shown(d, 1).state, 'filled');
});

test('intraday ends at the hour the broker sets: working orders go, positions are closed, and delivery stays', () => {
  const run = (step: number) => {
    const d = trading('square off');
    send(d, { qty: 300 }); send(d, { instrument: 'ITC', side: 'sell', qty: 500 }); send(d, { instrument: 'TITAN', product: 'delivery', qty: 10 });
    const far = send(d, { type: 'limit', price: d.feed.quote('RELIANCE').bandLow, qty: 10 });
    while (d.market.view.tick < DAY_TICKS) d.run(step);
    return { d, far: shown(d, far.id), account: d.broker.account() };
  };
  const { d, far, account } = run(DAY_TICKS), closing = account.orders.filter((o) => o.squareOff);
  assert.equal(far.state, 'cancelled');
  assert.deepEqual(closing.map((o) => [o.request.instrument, o.request.side, o.state]).sort(), [['ITC', 'buy', 'filled'], ['RELIANCE', 'sell', 'filled']]);
  assert.ok(closing.every((o) => o.time - account.orders[0]!.time === HOURS.squareOff.shares - HOURS.opens - 300));
  assert.deepEqual(account.positions.map((p) => [p.instrument, p.qty]), [['RELIANCE', 0], ['ITC', 0], ['TITAN', 10]]);
  assert.equal(rule(d.broker.place(order())), 'session');
  assert.deepEqual(run(977).account, account, 'however the day is stepped');
});

const live = (d: SimDesk) => d.broker.account().orders.filter((o) => ['sent', 'open', 'waiting', 'part filled'].includes(o.state)), held = (d: SimDesk, product = 'intraday') => d.broker.account().positions.find((p) => p.instrument === 'RELIANCE' && p.product === product);
const stepOf = (d: SimDesk) => d.feed.about.instruments.find((x) => x.id === 'RELIANCE')!.tick, near = (d: SimDesk, by: number) => { const t = stepOf(d); return Math.round(d.feed.quote('RELIANCE').last * (1 + by) / t) * t; };

test('a stop and a target stand for all of a position, follow its size, and hold nothing back', () => {
  const d = trading('exits'), { broker } = d, stop = near(d, -0.02), target = near(d, 0.02);
  assert.equal(rule(broker.place(order({ exits: { stop: target } }))), 'exit', 'a stop under the price, for what is bought');
  assert.equal(rule(broker.place(order({ exits: { stop: stop + 1 } }))), 'tick');
  send(d, { exits: { stop, target } });
  assert.deepEqual(held(d)!.exits, { stop, target });
  d.run(1);
  const legs = () => live(d).map((o) => [o.exit, o.request.side, o.left, o.request.trigger ?? o.request.price]);
  assert.deepEqual(legs(), [['stop', 'sell', 100, stop], ['target', 'sell', 100, target]]);
  assert.equal(broker.account().funds.used, held(d)!.margin);
  assert.equal(held(d)!.margin, Math.ceil(held(d)!.average * 100 / 5));
  // More of it, then less of it, and they go with it.
  send(d, { qty: 50 }); d.run(2);
  assert.deepEqual(legs().map((l) => l[2]), [150, 150]);
  send(d, { side: 'sell', qty: 30 }); d.run(2);
  assert.deepEqual(legs().map((l) => l[2]), [120, 120]);
  // Moved by its own order, and taken away by it.
  const [s, t] = live(d);
  assert.equal(rule(broker.change(s!.id, { trigger: stop + 10 * stepOf(d) })), 'taken'); d.run(1);
  assert.deepEqual([held(d)!.exits!.stop, rule(broker.change(s!.id, { qty: 10 }))], [stop + 10 * stepOf(d), 'exit']);
  broker.cancel(t!.id); d.run(3);
  assert.deepEqual([held(d)!.exits, legs().length], [{ stop: stop + 10 * stepOf(d) }, 1]);
  // Closing by hand takes what is left away in the same second.
  send(d, { side: 'sell', qty: 120 }); d.run(1);
  assert.deepEqual([held(d)!.qty, held(d)!.exits, live(d).length], [0, undefined, 0]);
});

test('when one of the two trades the other goes, and nothing is ever sold twice', () => {
  for (const seed of ['one', 'two', 'three', 'four', 'five', 'six']) for (const side of ['buy', 'sell'] as const) {
    const d = trading(seed), { broker } = d, way = side === 'buy' ? 1 : -1;
    send(d, { side, qty: 300, exits: { stop: near(d, -0.0012 * way), target: near(d, 0.0012 * way) } });
    for (let i = 0; i < 4000 && held(d)!.qty; i++) { d.run(1); assert.ok(held(d)!.qty * way >= 0, 'it never turns the position over'); }
    d.run(3);
    const exits = broker.account().orders.filter((o) => o.exit), sold = exits.reduce((a, o) => a + o.filled, 0);
    assert.deepEqual([held(d)!.qty, live(d).length, held(d)!.exits, sold], [0, 0, undefined, 300], `${seed} ${side}`);
  }
});

test('a stop that follows the price never goes back, and the day is the same however it is stepped', () => {
  const run = (step: number) => { const d = trading('follow'); send(d, { exits: { trail: Math.round(near(d, 0.003) - near(d, 0)) } }); const from = d.market.view.tick, seen: number[] = []; while (d.market.view.tick < from + 3000) { d.run(Math.min(step, from + 3000 - d.market.view.tick)); const s = held(d)?.exits?.stop; if (s) seen.push(s); } return { seen, account: d.broker.account() }; };
  const slow = run(1);
  assert.ok(slow.seen.length > 20 && slow.seen.every((s, i) => !i || s >= slow.seen[i - 1]!) && slow.seen.at(-1)! > slow.seen[0]!);
  assert.deepEqual(run(120).account, slow.account);
});

test('a position gets exits later, an entry that waits sets them when it fills, and a new way round starts afresh', () => {
  const d = trading('later'), { broker } = d;
  assert.equal(rule2(broker.protect('RELIANCE', 'intraday', { stop: near(d, -0.01) })), 'position');
  send(d, {}); assert.equal(rule2(broker.protect('RELIANCE', 'intraday', { stop: near(d, -0.02), target: near(d, 0.02) })), 'done'); d.run(1);
  assert.equal(live(d).length, 2);
  assert.equal(rule2(broker.protect('RELIANCE', 'intraday', {})), 'done'); d.run(2);
  assert.deepEqual([live(d).length, held(d)!.exits], [0, undefined]);
  // Turned from long to short, with exits of its own.
  broker.protect('RELIANCE', 'intraday', { stop: near(d, -0.02) }); d.run(1);
  send(d, { side: 'sell', qty: 250, exits: { stop: near(d, 0.02) } }); d.run(2);
  assert.deepEqual([held(d)!.qty, live(d).map((o) => [o.exit, o.request.side, o.left])], [-150, [['stop', 'buy', 150]]]);
});
const rule2 = (a: Done) => (a.ok ? 'done' : a.refusal.rule);

test('shares turn from one product to the other, paid for and taxed as what they became', () => {
  const d = trading('convert'), { broker } = d;
  assert.equal(rule2(broker.convert('NOBODY', 'intraday', 1)), 'position');
  send(d, { exits: { stop: near(d, -0.02) } }); d.run(1);
  const before = broker.account(), { average } = held(d)!;
  assert.equal(rule2(broker.convert('RELIANCE', 'intraday', 101)), 'size');
  assert.equal(rule2(broker.convert('RELIANCE', 'intraday', 40)), 'done'); d.run(2);
  const after = broker.account(), value = average * 40;
  assert.deepEqual([held(d)!.qty, held(d, 'delivery')!.qty, live(d).map((o) => [o.request.product, o.left])], [60, 40, [['intraday', 60]]]);
  assert.ok(Math.abs(after.funds.used - (Math.ceil(average * 60 / 5) + value)) < 2);
  // A tenth of a percent of tax, and stamp duty at five times the rate.
  assert.ok(Math.abs(after.funds.charges.tax - before.funds.charges.tax - value * 0.001) < 2);
  assert.equal(after.funds.charges.brokerage, before.funds.charges.brokerage);
  assert.equal(rule2(broker.convert('RELIANCE', 'intraday', 60)), 'done'); d.run(2);
  assert.deepEqual([held(d)!.qty, held(d, 'delivery')!.exits !== undefined, live(d).map((o) => [o.request.product, o.left])], [0, true, [['delivery', 100]]]);
  const big = trading('too much'); send(big, { qty: 2500 });
  assert.equal(rule2(big.broker.convert('RELIANCE', 'intraday', 2500)), 'margin');
  assert.equal(held(big)!.qty, 2500, 'nothing moves without the money');
});

test('the contract note adds up to the account', () => {
  const d = trading('note'); send(d, { qty: 130 }); send(d, { instrument: 'ITC', side: 'sell', qty: 700 }); send(d, { side: 'sell', qty: 130 });
  const note = d.broker.note(), { charges, realised } = d.broker.account().funds;
  assert.deepEqual([note.lines.length, note.charges, note.lines.reduce((a, l) => a + l.brokerage, 0)], [3, charges, charges.brokerage]);
  assert.equal(note.lines.filter((l) => l.instrument === 'RELIANCE').reduce((a, l) => a + (l.side === 'sell' ? l.value : -l.value), 0), realised);
  assert.equal(note.net, note.sold - note.bought - charges.total);
});
