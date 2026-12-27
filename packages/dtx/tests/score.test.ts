import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Account, Charges, Exits, Fill, Order, Side } from '../src/contract/broker.ts';
import type { Paise, Time } from '../src/contract/feed.ts';
import { scoreOf, secondsOf, tripsOf, type Seconds } from '../src/desk/score.ts';
import { HOURS, tickAt } from '@nepenthe/market-core';
import { deskOf, order } from './help.ts';

const START = 100_000;
/** An account as a broker would tell it, from its orders alone: who, which way, how many, at what, when, and for what charge. */
function told(lines: [instrument: string, side: Side, qty: number, px: Paise, time: Time, charges: Paise, exits?: Exits][], last: Record<string, Paise>, total: Paise): Account {
  const orders = lines.map(([instrument, side, qty, px, time, charges, exits], i): Order => ({ id: i + 1, time, request: { instrument, side, product: 'intraday', type: 'market', qty, validity: 'day', ...(exits ? { exits } : {}) }, state: 'filled', filled: qty, left: 0, average: px, charges }));
  const fills = lines.map(([instrument, side, qty, px, time], i): Fill => ({ order: i + 1, time, instrument, side, product: 'intraday', px, qty })), gross = lines.reduce((a, [id, side, qty, px]) => a + (side === 'buy' ? 1 : -1) * qty * (last[id]! - px), 0), none: Charges = { brokerage: total, tax: 0, exchange: 0, regulator: 0, stamp: 0, gst: 0, total };
  return { orders, fills, positions: Object.entries(last).map(([instrument, px]) => ({ instrument, product: 'intraday', qty: 0, average: 0, last: px, realised: 0, open: 0, charges: 0, margin: 0 })), funds: { start: START, used: 0, free: 0, realised: gross, open: 0, charges: none, worth: START + gross - total } };
}

/*
 * Worked out by hand, in paise.
 *   1. Buys 100 at 1000 with a stop at 990, sells at 1008. Made 800, charged 20, kept 780. It risked 1,000. Best +1,200 at 1012, worst −400 at 996.
 *   2. Sells 50 short at 400, buys back at 404. Lost 200, charged 10, so −210. Best +100 at 398, worst −250 at 405. No stop.
 *   3. Buys 100 at 1000, sells 150 at 1002. The first 100 close it: made 200, charged 10 and two thirds of 15, kept 180.
 *   4. The other 50 are sold short at 1002, and still open at 1004. Lost 100, charged 5 and the paisa that rounding left over, so −106. Best +100 at 1000.
 */
const ACCOUNT = told([
  ['R', 'buy', 100, 1000, 100, 10, { stop: 990 }], ['R', 'sell', 100, 1008, 110, 10], ['I', 'sell', 50, 400, 120, 5], ['I', 'buy', 50, 404, 130, 5], ['R', 'buy', 100, 1000, 140, 10], ['R', 'sell', 150, 1002, 150, 15],
], { R: 1004, I: 404 }, 56);
const PRICES = new Map<string, Seconds>([['R', [[90, 700], [102, 1010], [104, 996], [108, 1012], [145, 1001], [155, 1000], [160, 1004]]], ['I', [[122, 398], [126, 405], [150, 300]]]]);

test('the scorecard matches a session that was worked out by hand', () => {
  const s = scoreOf(ACCOUNT, PRICES, 170);
  assert.deepEqual(s.trips.map((t) => [t.instrument, t.way, t.from, t.to, t.still, t.qty, t.gross, t.net, t.risk, t.stop, t.best, t.worst]), [
    ['R', 1, 100, 110, false, 100, 800, 780, 1000, true, 1200, -400], ['I', -1, 120, 130, false, 50, -200, -210, undefined, false, 100, -250],
    ['R', 1, 140, 150, false, 100, 200, 180, undefined, false, 200, 0], ['R', -1, 150, 170, true, 50, -100, -106, undefined, false, 100, -100],
  ]);
  // Result: 800 − 200 + 200 − 100 is 700, less 56. The winners made 1,000 before charges.
  assert.deepEqual([s.gross, s.charges, s.net, s.costs], [700, 56, 644, 56 / 1000]);
  // Edge: two of four made money. 780 + 180 against 210 + 106.
  assert.deepEqual([s.wins, s.factor, s.each, s.units, s.win, s.loss], [2, 960 / 316, { of: 161, cases: 4 }, { of: 0.78, cases: 1 }, { of: 480, cases: 2 }, { of: -158, cases: 2 }]);
  // Risk: from +990 at 1010 to −410 at 996. Below its best for 2 seconds at first, 4 before 1012, and the 60 after 110 to the end.
  assert.deepEqual([s.drawdown, s.largest?.net, s.stops], [{ most: 1400, under: 66, of: 70 }, -210, 1]);
  // Behaviour: 700 kept of 1,200 + 100 + 200 + 100. Winners were held 10 seconds each, and losers 10 and 20.
  assert.deepEqual([s.kept, s.heat, s.held], [{ share: 700 / 1600, best: 1600, cases: 4 }, -400, { winners: { of: 10, cases: 2 }, losers: { of: 15, cases: 2 } }]);
});

test('nothing is made up where there is nothing to count', () => {
  const none = scoreOf(told([], {}, 0), new Map(), 50);
  assert.deepEqual([none.trips, none.net, none.wins, none.costs, none.factor, none.each, none.units, none.largest, none.kept, none.held, none.drawdown], [[], 0, 0, undefined, undefined, undefined, undefined, undefined, undefined, {}, { most: 0, under: 0, of: 0 }]);
  const won = scoreOf(told([['R', 'buy', 10, 100, 1, 1], ['R', 'sell', 10, 105, 2, 1]], { R: 105 }, 2), new Map([['R', [[1, 100], [2, 105]]]]), 3);
  assert.deepEqual([won.factor, won.loss, won.wins, won.drawdown.under], [undefined, undefined, 1, 1]);
});

test('a stop that is put there later counts, at where it first stood', () => {
  const a = told([['R', 'buy', 100, 1000, 100, 0], ['R', 'sell', 100, 995, 120, 0]], { R: 995 }, 0);
  a.orders.splice(1, 1, { ...a.orders[1]!, exit: 'stop', time: 105, first: 980, request: { ...a.orders[1]!.request, type: 'stop', trigger: 996 } });
  const [t] = tripsOf(a, new Map(), 130);
  assert.deepEqual([t!.stop, t!.risk, t!.net], [true, 2000, -500]);
  // One that locks in a profit risks nothing, so the trade has a stop and no units.
  a.orders[1] = { ...a.orders[1]!, first: 1002 };
  assert.deepEqual([tripsOf(a, new Map(), 130)[0]!.stop, tripsOf(a, new Map(), 130)[0]!.risk], [true, undefined]);
});

test('on the live desk it adds up to the account, to the paisa', () => {
  const desk = deskOf('score'), { broker, feed, market: { view } } = desk, trade = (more: Parameters<typeof order>[0], then: number) => { assert.ok(broker.place(order(more)).ok); desk.run(then); };
  desk.run(HOURS.opens + 300);
  trade({ qty: 300, exits: { trail: 500 } }, 400); trade({ instrument: 'ITC', side: 'sell', qty: 800 }, 300); trade({ side: 'sell', qty: 500 }, 200); trade({ instrument: 'ITC', side: 'buy', qty: 700 }, 700); trade({ instrument: 'TITAN', product: 'delivery', qty: 20 }, 300);
  broker.convert('TITAN', 'delivery', 20);
  desk.run(tickAt('11:00') - view.tick);
  const account = broker.account(), now = feed.clock(1).time, prices = new Map(['RELIANCE', 'ITC', 'TITAN'].map((id) => [id, secondsOf(feed.prints(id, 0))])), s = scoreOf(account, prices, now);
  assert.equal(s.net, account.funds.worth - account.funds.start);
  assert.ok(Math.abs(s.trips.reduce((a, t) => a + t.net, 0) - s.net) < 1e-6 && Math.abs(s.trips.reduce((a, t) => a + t.gross, 0) - s.gross) < 1e-6);
  assert.ok(s.trips.length >= 4 && s.stops >= 1 && s.units!.cases >= 1);
  // The order's own charges are the day's, but for a paisa here and there and the shares that changed product.
  assert.ok(s.trips.every((t) => t.best >= 0 && t.worst <= 0 && t.best >= t.gross && t.worst <= t.gross));
  assert.ok(s.drawdown.most >= Math.max(0, account.funds.start - account.funds.worth) && s.drawdown.under <= s.drawdown.of);
});
