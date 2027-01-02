import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tradingDay } from '../src/calendar.ts';
import { makeDay, type Making } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { DAY_TICKS, HOURS, RULESET, type DaySettings, type Market, type Ticker, type Way } from '../src/index.ts';
import { PAIRS } from '../src/crowd/pairs.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { INSTITUTIONS } from '../src/world/settings.ts';
import type { WildKind } from '../src/world/wildcards.ts';
import { worldOf } from '../src/world/world.ts';
import { xray, type Sent } from '../src/xray.ts';

const SOME = ['RELIANCE', 'HDFCBANK', 'TITAN', 'ITC', 'TATACONSUM'];
const day = (seed: string, date = '2026-12-24', off: DaySettings['off'] = []): DaySettings => ({ ruleset: RULESET, seed, date, wire: 'normal', off });
const some = (seed: string, date?: string, making: Making = {}): Market => makeDay(day(seed, date), { companies: SOME, checkpoints: false, ...making });
const sum = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0);

test('every order of an institution belongs to a plan, and together they come to what the plan traded', () => {
  for (const seed of ['plans-1', 'plans-2', 'plans-3']) {
    const m = some(seed); m.step(DAY_TICKS);
    const { plans, orders } = xray(m), mine = new Map<number, Sent[]>(), { shares } = hidden(m).holdings();
    for (const o of orders()) {
      if (o.plan) mine.set(o.plan, [...(mine.get(o.plan) ?? []), o]);
      else assert.notEqual(o.by, 'large', 'an institution traded without a plan');
    }
    assert.ok(plans().length > 10 && plans().some((p) => p.done > 0));
    for (const p of plans()) {
      const sent = mine.get(p.id) ?? [];
      assert.ok(sent.every((o) => o.ticker === p.ticker && o.way === p.way && o.by === 'large'));
      assert.equal(sum(sent.map((o) => o.filled ?? 0)), p.done, `${p.who.kind} ${p.who.number} in ${p.ticker}`);
      assert.ok(p.done <= p.today && p.before + p.today <= p.total);
      // Nothing stands in the way of an order that names no price, so all of the day's part is done.
      if (p.limit === undefined) assert.equal(p.done, p.today, `${p.style} ${p.why}`);
      mine.delete(p.id);
    }
    assert.equal(mine.size, 0);
    // What each of them holds more or less of tonight is what its plans traded.
    m.view.instruments.forEach(({ id }, i) => INSTITUTIONS.forEach(({ kind }, who) => {
      const own = plans().filter((p) => p.ticker === id && p.who.kind === kind && p.who.number === INSTITUTIONS.slice(0, who + 1).filter((x) => x.kind === kind).length);
      assert.equal(shares[i]![1 + who], sum(own.map((p) => p.way * p.done)));
    }));
  }
});

test('a plan runs over days, and is the same whatever happens while it is worked', () => {
  const quiet = some('same'), loud = some('same');
  loud.step(3000); loud.submit({ type: 'order', ticker: 'RELIANCE', side: 'sell', kind: 'market', qty: 400_000 }); loud.step(3000); quiet.step(6000);
  const meant = (m: Market) => xray(m).plans().map(({ done, ...p }) => p);
  assert.deepEqual(meant(loud), meant(quiet));
  const world = worldOf('same'), place = world.placeOf('2026-12-24');
  let met = 0;
  for (const p of world.institutions.on(place)) {
    const next = world.institutions.on(place + 1).find((x) => x.id === p.id);
    if (!next) continue;
    met++;
    assert.equal(next.day, p.day + 1);
    assert.ok(next.before >= p.before && next.before <= p.before + p.today && next.total === p.total && next.way === p.way);
  }
  assert.ok(met > 30);
});

test('the spoofer takes back what was never meant, and ends with nothing', () => {
  let walls = 0;
  for (let i = 0, date = '2026-12-24'; i < 6 && walls < 6; i++, date = tradingDay(date, 1)) {
    const m = makeDay(day('spoofs', date), { checkpoints: false }), { orders } = xray(m);
    m.step(HOURS.closes);
    const sent = orders().filter((o) => o.by === 'spoofer' && o.kind === 'limit');
    if (!sent.length) continue;
    // A wall is several orders sent on one tick one way, and the one that is meant goes the other way.
    for (const at of new Set(sent.map((o) => o.tick))) {
      const act = sent.filter((o) => o.tick === at), ways = [1, -1].map((w) => act.filter((o) => o.way === w)).sort((a, b) => b.length - a.length), [wall] = ways;
      if (wall!.length < 2) continue;
      walls++;
      assert.ok(wall!.every((o) => o.how === 'asked' && o.ended !== undefined && o.ended - o.tick <= 100), JSON.stringify(wall));
      assert.ok(sum(wall!.map((o) => o.filled!)) < 0.1 * sum(wall!.map((o) => o.qty)));
    }
    for (const s of hidden(m).holdings().shares) assert.equal(s[1 + INSTITUTIONS.length + PAIRS.length], 0);
  }
  assert.ok(walls >= 6, `${walls} walls`);
});

test('day traders and trading desks hold nothing overnight, and day traders’ stops are their own', () => {
  const m = makeDay(day('flat'), { checkpoints: false }); m.step(DAY_TICKS);
  const { flow, orders } = xray(m), { shares } = hidden(m).holdings(), usual = (i: number) => m.view.quote(m.view.instruments[i]!.id).volume;
  let traded = 0;
  m.view.instruments.forEach((_, i) => {
    const own = shares[i]!.slice(-12), desks = INSTITUTIONS.flatMap(({ kind }, who) => (kind === 'trading desk' ? [shares[i]![1 + who]!] : []));
    assert.ok(sum([...own, ...desks].map(Math.abs)) < 0.001 * usual(i), `${m.view.instruments[i]!.id} ${String(own)} ${String(desks)}`);
    traded += sum(own.map(Math.abs));
  });
  const mine = orders().filter((o) => o.by === 'day'), stops = mine.filter((o) => o.kind === 'stop');
  assert.ok(stops.length > 200 && stops.some((o) => o.how === 'filled') && stops.some((o) => o.how === 'asked'), `${stops.length} stops`);
  const by = flow('RELIANCE', 0, DAY_TICKS);
  assert.ok(Math.abs(by.desk) + Math.abs(by.day) < 0.001 * m.view.quote('RELIANCE').volume, JSON.stringify(by));
  assert.ok(traded >= 0);
});

test('a copy of a day keeps who sent what, and adds to its own', () => {
  const m = some('kept', undefined, { checkpoints: true }); m.step(7000);
  const then = m.fork(4000), now = m.fork(), before = xray(m).orders();
  assert.deepEqual(xray(now).orders(), before);
  m.step(500);
  assert.deepEqual(xray(now).orders(), before);
  then.step(3500); now.step(500);
  assert.deepEqual(xray(then).orders(), xray(m).orders());
  assert.deepEqual(xray(now).plans(), xray(m).plans());
});

test('a trader of the whole market shows another number in every company', () => {
  const m = makeDay(day('badges'), { checkpoints: false }); m.step(HOURS.opens + 6000);
  // One institution that buys in many companies would otherwise be the one number seen in many tapes.
  const seen = new Map<number, Set<Ticker>>();
  for (const { id } of m.view.instruments) for (const t of m.view.trades(id, 0)) for (const who of [t.buyer, t.seller]) { const at = seen.get(who) ?? new Set(); at.add(id); seen.set(who, at); }
  assert.equal(Math.max(...[...seen.values()].map((s) => s.size)), 1);
  assert.ok(seen.size > 2000 && [...seen.keys()].every((n) => n >= 1000 && n < 10_000));
});

/** The first session of a world that deals one of these, and the day with it and without it. */
function dealt(kind: WildKind, nth = 0): { at: number; way: Way; ticker: Ticker; storm: number; volatility: number; off: Market; on: Market } {
  const world = worldOf('wilds'), from = world.placeOf('2026-12-24');
  let place = from;
  for (let left = nth; ; place++) if (world.session(place).wild?.kind === kind && left-- === 0) break;
  const { date, storm, wild } = world.session(place), company = COMPANIES[wild!.company < 0 ? 18 : wild!.company]!, making = { companies: [company.id], whole: true, checkpoints: false };
  return { at: wild!.tick, way: wild!.way, ticker: company.id, storm, volatility: company.volatility, on: makeDay(day('wilds', date), making), off: makeDay(day('wilds', date, ['wildcards']), making) };
}
const mid = (m: Market, id: Ticker): number => { const { bid, ask, last } = m.view.quote(id); return bid && ask ? (bid + ask) / 2 : last; };
/** How far apart the two days are so many ticks after it began, in usual moves of the day, the way it went. */
const apart = ({ on, off, at, way, ticker, storm, volatility }: ReturnType<typeof dealt>, after: number): number => { for (const m of [on, off]) m.step(at + after - m.view.tick); return way * Math.log(mid(on, ticker) / mid(off, ticker)) / (storm * volatility); };

test('each rare event moves the market its own way', () => {
  // One that is news also moves the rest of the wire out of its way, so only the others leave everything before them as it was.
  for (const kind of ['mistake', 'squeeze', 'block'] as const) {
    const d = dealt(kind), first = kind === 'block' ? HOURS.preOpen.limitOnly - 40 : d.at - 1;
    for (const m of [d.on, d.off]) m.step(first);
    assert.equal(d.on.hash(), d.off.hash(), kind);
    assert.deepEqual(d.on.view.quote(d.ticker), d.off.view.quote(d.ticker), kind);
    assert.equal(xray(d.on).weather().wild, undefined);
  }
  for (const nth of [0, 1]) {
    const mistake = dealt('mistake', nth);
    // The price jumps for a second, comes most of the way back at once, and the rest of it over the next hour.
    const jumped = apart(mistake, 1), after = apart(mistake, 11);
    assert.ok(jumped > 0.2 && after > 0.04 && after < jumped, `a mistake pushed ${jumped} and then ${after}`);
    assert.ok(Math.abs(apart(mistake, 3600)) < 0.6);
    const hoax = dealt('hoax', nth), told = apart(hoax, 600), denied = apart(hoax, 1800);
    assert.ok(told > 0.25 && denied < told / 2, `a hoax went to ${told} and then ${denied}`);
    assert.ok(apart(dealt('squeeze', nth), 2400) > 0.15);
  }
  const block = dealt('block'); for (const m of [block.on, block.off]) m.step(HOURS.opens + 60);
  const opened = (m: Market) => sum(m.view.trades(block.ticker, 0).filter((t) => t.side === 'cross').map((t) => t.qty)), usual = COMPANIES.find((c) => c.id === block.ticker)!;
  assert.ok(opened(block.on) - opened(block.off) > 0.025 * usual.turnover * 100 / block.off.view.quote(block.ticker).last);
  assert.ok(Math.abs(apart(block, HOURS.opens + 60 - block.at)) < 0.2);
  const { kind, ticker, way } = xray(block.on).weather().wild!;
  assert.deepEqual([kind, ticker, way], ['block', block.ticker, block.way]);
  // A rate that nobody expected to move takes a bank the other way at once, and it stays there.
  const policy = dealt('policy');
  assert.ok(apart(policy, 120) < -0.4 && apart(policy, 3600) < -0.3);
});

test('a fright stops the whole market, and it opens again', () => {
  const world = worldOf('wilds');
  let place = world.placeOf('2026-12-24');
  while (world.session(place).wild?.kind !== 'fright') place++;
  const { date, wild } = world.session(place), m = makeDay(day('wilds', date), { checkpoints: false });
  m.step(wild!.tick);
  const before = m.view.indexMove, phases = new Set<string>();
  let low = 0;
  while (m.view.tick < Math.min(DAY_TICKS, wild!.tick + 9000)) { m.step(20); phases.add(m.view.phase); low = Math.min(low, m.view.indexMove); }
  assert.ok(before > -0.06 && low <= -0.1 && phases.has('halt') && phases.has('trading'), `${before} ${low} ${[...phases].join(' ')}`);
  assert.ok(m.view.indexMove > low + 0.01);
});
