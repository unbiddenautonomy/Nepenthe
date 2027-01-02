/**
 * How believable the market is: the plan's tests of the tape, over many simulated days. Usage: node scripts/believable.ts [days] [--check]
 * A day is one session of every company, each in a market of its own, and a few sessions of the whole market for what only that can show.
 * The tests that need options or futures come with those.
 */
import { makeDay } from '../src/day.ts';
import { open } from '../src/internal.ts';
import { HOURS, RULESET, type Market, type Ticker } from '../src/index.ts';
import { COMPANIES, SQUARE_OFF } from '../src/rulebook.ts';
import type { Way } from '../src/units.ts';
import { roundStep, type Program } from '../src/world/institutions.ts';
import { LOADS } from '../src/world/loads.ts';
import { worldOf } from '../src/world/world.ts';
import { sessionOf } from './sessions.ts';
import { about, daysAsked, mean, onEveryCore, report } from './workers.ts';

const MINUTE = 60, MINUTES = (HOURS.closes - HOURS.opens) / MINUTE, LAGS = 30, SEED = 'believable';
/** Sums over pairs of numbers, which give their correlation. */
class Pairs { n = 0; x = 0; y = 0; xx = 0; yy = 0; xy = 0;
  add(x: number, y: number) { this.n++; this.x += x; this.y += y; this.xx += x * x; this.yy += y * y; this.xy += x * y; }
  static sum(all: Pairs[]) { const s = new Pairs(); for (const p of all) { s.n += p.n; s.x += p.x; s.y += p.y; s.xx += p.xx; s.yy += p.yy; s.xy += p.xy; } return s; }
}
const correlation = ({ n, x, y, xx, yy, xy }: Pairs) => (n * xy - x * y) / Math.sqrt((n * xx - x * x) * (n * yy - y * y));
const middleOf = (m: Market, t: Ticker) => { const q = m.view.quote(t); return q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last; };

interface Tape { company: number; squares: number; fourths: number; n: number; lags: number[]; tame: number[]; clusters: Pairs; heavy: number; flow: Pairs; first: number; final: number; spread: number; closing: number; opening: number; round: [number, number]; bump: number; turnover: number; trades: number }
/** One company through one whole day, with its news. */
function tape(job: number): Tape {
  const company = job % COMPANIES.length, { id, volatility } = COMPANIES[company]!, { date, session } = sessionOf(SEED, job), m = makeDay({ ruleset: RULESET, seed: SEED, date, wire: 'normal' }, { companies: [id], whole: true, checkpoints: false });
  m.step(HOURS.opens);
  const opening = m.view.quote(id).volume, path = [middleOf(m, id)], volumes: number[] = [], spreads: number[] = [], round: [number, number] = [0, 0], { tick } = m.view.instruments[0]!, usual = volatility * Math.sqrt(LOADS[company]!.day / MINUTES);
  let before = opening;
  for (let i = 1; i <= MINUTES; i++) {
    m.step(MINUTE);
    const q = m.view.quote(id);
    path.push(middleOf(m, id)); volumes.push(q.volume - before); before = q.volume;
    if (q.bid && q.ask) spreads.push((q.ask - q.bid) / tick);
    if (i % 5 === 0) for (const side of ['bids', 'asks'] as const) {
      // What rests at a round price, against the prices on either side of it.
      const sizes = new Map(m.view.depth(id, side, 400).map((l) => [l.px, l.qty])), best = side === 'bids' ? q.bid : q.ask, step = roundStep(best);
      for (const px of [Math.floor(best / step) * step, Math.ceil(best / step) * step]) if (sizes.has(px) && Math.abs(px - best) > 4 * tick) { round[0] += sizes.get(px)!; round[1] += [-3, -2, -1, 1, 2, 3].reduce((a, k) => a + (sizes.get(px + k * tick) ?? 0), 0) / 6; }
    }
  }
  const traded = before;
  m.step(Infinity);
  const r = path.slice(1).map((p, i) => Math.log(p / path[i]!) / usual), five = Array.from({ length: MINUTES / 5 }, (_, i) => Math.abs(Math.log(path[5 * i + 5]! / path[5 * i]!) / usual)), fives = Array.from({ length: MINUTES / 5 }, (_, i) => volumes.slice(5 * i, 5 * i + 5).reduce((a, b) => a + b, 0));
  const clusters = new Pairs(), heavy = new Pairs(), flow = new Pairs(), ways = m.view.trades(id, 0).flatMap((t) => (t.side === 'cross' ? [] : [t.side === 'buy' ? 1 : -1]));
  five.forEach((x, i) => { if (i + 12 < five.length) clusters.add(x, five[i + 12]!); heavy.add(x, fives[i]!); });
  ways.forEach((w, i) => { if (i + 50 < ways.length) flow.add(w, ways[i + 50]!); });
  spreads.sort((a, b) => a - b);
  const q = m.view.quote(id), span = (from: number, to: number) => volumes.slice((from - HOURS.opens) / MINUTE, (to - HOURS.opens) / MINUTE).reduce((a, b) => a + b, 0), half = 30 * MINUTE, usualHalf = (traded - opening) / (MINUTES / 30);
  return {
    company, squares: r.reduce((a, x) => a + x * x, 0), fourths: r.reduce((a, x) => a + x ** 4, 0), n: r.length, lags: Array.from({ length: LAGS }, (_, k) => r.reduce((a, x, i) => (i > k ? a + x * r[i - k - 1]! : a), 0)),
    tame: (() => { const c = r.map((x) => Math.max(-5, Math.min(5, x))), all = c.reduce((a, x) => a + x * x, 0); return [all, ...Array.from({ length: LAGS }, (_, k) => c.reduce((a, x, i) => (i > k ? a + x * c[i - k - 1]! : a), 0))]; })(),
    clusters, heavy: correlation(heavy), flow, first: span(HOURS.opens, HOURS.opens + half) / usualHalf, final: span(HOURS.closes - half, HOURS.closes) / usualHalf, spread: spreads[spreads.length >> 1]!,
    closing: (q.volume - traded) / q.volume, opening: opening / q.volume, round, bump: span(SQUARE_OFF, HOURS.closes) / span(SQUARE_OFF - (HOURS.closes - SQUARE_OFF), SQUARE_OFF), turnover: q.value / 100 / (COMPANIES[company]!.turnover * session.busy[company]!), trades: ways.length,
  };
}

const SHARES = [0.01, 0.04, 0.16];
/** How far one large order has moved the price by the time it is done, in the company's usual days: half of what lies between a day with it and a day with its opposite. */
function program(job: number): number[] {
  const company = job % COMPANIES.length, { id, volatility } = COMPANIES[company]!, { date, session, place } = sessionOf(`${SEED} programs`, job), today = (share: number) => Math.round(share * COMPANIES[company]!.turnover * 100 / COMPANIES[company]!.level * session.busy[company]!);
  const run = (share: number, way: Way) => {
    const order: Program = { id: 999_999, who: 0, company: 0, way, why: 'risk', style: 'steady', total: today(share), began: place, sessions: 1, before: 0, day: 1, today: today(share) };
    const m = makeDay({ ruleset: RULESET, seed: `${SEED} programs`, date, wire: 'normal' }, { companies: [id], whole: true, checkpoints: false, extra: [order] }), { until } = open(m).state.crowds[0]!.hands.works.at(-1)!;
    // The price is averaged over the last few minutes of the order's hours, so that one moment says less.
    m.step(until - 300);
    let sum = 0;
    for (let i = 0; i < 12; i++) { m.step(30); sum += Math.log(middleOf(m, id)) / 12; }
    return sum;
  };
  return SHARES.map((share) => (run(share, 1) - run(share, -1)) / 2 / (volatility * session.storm * Math.sqrt(LOADS[company]!.day)));
}

/** The pairs of an industry's largest company and the others, a few seconds apart, in the whole market. */
function whole(job: number): { leads: Pairs; lags: Pairs } {
  const { date } = sessionOf(`${SEED} whole`, job), m = makeDay({ ruleset: RULESET, seed: `${SEED} whole`, date, wire: 'normal' }, { checkpoints: false }), by = new Map<string, Ticker[]>(), paths = new Map<Ticker, number[]>();
  for (const c of [...COMPANIES].sort((a, b) => b.weight - a.weight)) by.set(c.industry, [...(by.get(c.industry) ?? []), c.id]);
  m.step(HOURS.opens + 60);
  const steps = 1200, every = 10;
  for (let i = 0; i < steps; i++) { for (const c of COMPANIES) (paths.get(c.id) ?? paths.set(c.id, []).get(c.id)!).push(Math.log(middleOf(m, c.id)) / c.volatility); m.step(every); }
  const leads = new Pairs(), lags = new Pairs(), moved = (t: Ticker, i: number, over: number) => paths.get(t)![i + over]! - paths.get(t)![i]!;
  for (const [, [leader, ...others]] of by) for (const o of others) for (let i = 1; i + 4 < steps; i++) { leads.add(moved(leader!, i - 1, 1), moved(o, i, 3)); lags.add(moved(o, i - 1, 1), moved(leader!, i, 3)); }
  return { leads, lags };
}

/** `--only=impact` and the like leave the rest out while something is being tuned. */
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7), when = (part: string, n: number) => (only === undefined || only === part ? n : 0);
const days = daysAsked(12), programs = when('impact', Math.min(4000, days * COMPANIES.length >> 1)), wholes = when('whole', Math.max(4, Math.min(40, days >> 2))), jobs = when('tapes', days * COMPANIES.length);
type Done = { tape: Tape } | { program: number[] } | { whole: ReturnType<typeof whole> };
const done = await onEveryCore<Done>(import.meta.url, jobs + programs + wholes, (i) => (i < jobs ? { tape: tape(i) } : i < jobs + programs ? { program: program(i - jobs) } : { whole: whole(i - jobs - programs) }));
const tapes = done.flatMap((d) => ('tape' in d ? [d.tape] : [])), pushes = done.flatMap((d) => ('program' in d ? [d.program] : [])), markets = done.flatMap((d) => ('whole' in d ? [d.whole] : []));
const { want, done: finish } = report(), by = COMPANIES.map((c, i) => ({ ...c, all: tapes.filter((t) => t.company === i) })), sum = (x: number[]) => x.reduce((a, b) => a + b, 0), fixed = (x: number, n = 2) => x.toFixed(n), give = ([x, wide]: [number, number], n = 2) => `${fixed(x, n)} give or take ${fixed(wide, n)}`;

console.log(`${days} days of every company, ${programs} large orders, ${wholes} days of the whole market\n`);
const kurtosis = by.map(({ all }) => sum(all.map((t) => t.fourths)) * sum(all.map((t) => t.n)) / sum(all.map((t) => t.squares)) ** 2 - 3);
want('fat tails', mean(kurtosis) > 3, `excess kurtosis of a minute ${fixed(mean(kurtosis), 1)}, from ${fixed(Math.min(...kurtosis), 1)} to ${fixed(Math.max(...kurtosis), 1)}`);
const acf = Array.from({ length: LAGS }, (_, k) => mean(by.map(({ all }) => sum(all.map((t) => t.lags[k]!)) / sum(all.map((t) => t.squares))))), worst = acf.slice(1).reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0);
want('no easy prediction', Math.abs(worst) < 0.05 && Math.abs(acf[0]!) < 0.05, `a minute and the next ${fixed(acf[0]!, 3)}, and the furthest from nothing at 2 to ${LAGS} minutes ${fixed(worst, 3)}`);
console.log(`       the same at ${[1, 2, 3, 5, 10, 20, 30].map((k) => `${k}: ${fixed(acf[k - 1]!, 3)}`).join('  ')}`);
console.log(`       a minute moves ${fixed(Math.sqrt(sum(tapes.map((t) => t.squares)) / sum(tapes.map((t) => t.n))))} times what the day's move would spread over its minutes`);
console.log(`       and with every jump cut short ${[1, 2, 3, 5, 10, 20, 30].map((k) => `${k}: ${fixed(mean(by.map(({ all }) => sum(all.map((t) => t.tame[k]!)) / sum(all.map((t) => t.tame[0]!)))), 3)}`).join('  ')}`);
const clusters = by.map(({ all }) => correlation(Pairs.sum(all.map((t) => t.clusters))));
want('volatility clusters', mean(clusters) > 0.1, `five-minute moves an hour apart ${give(about(clusters))}`);
want('a busy open and close', mean(tapes.map((t) => t.first)) >= 1.5 && mean(tapes.map((t) => t.final)) >= 1.5, `${fixed(mean(tapes.map((t) => t.first)))} and ${fixed(mean(tapes.map((t) => t.final)))} times an average half hour`);
const flow = by.map(({ all }) => correlation(Pairs.sum(all.map((t) => t.flow))));
want('flow persists', mean(flow) > 0.05, `the way of trades fifty apart ${give(about(flow), 3)}`);
const impact = SHARES.map((_, k) => about(pushes.map((p) => p[k]!))), ratios = [impact[1]![0] / impact[0]![0], impact[2]![0] / impact[1]![0]];
want('impact grows as a square root', ratios.every((x) => x > 1.4 && x < 2.6), `orders of 1, 4 and 16% of a day move it ${impact.map((x) => give(x, 3)).join(', ')} usual days, so four times as much moves it ${ratios.map((x) => fixed(x)).join(' and ')} times as far`);
const busy = new Set([...COMPANIES].sort((a, b) => b.turnover - a.turnover).slice(0, 20).map((c) => c.id)), spread = (is: boolean) => by.filter((c) => busy.has(c.id) === is).map(({ all }) => mean(all.map((t) => t.spread)));
want('tight spreads', mean(spread(true)) <= 2 && Math.max(...spread(false)) < 5, `${fixed(mean(spread(true)), 1)} ticks for the twenty busiest, and at most ${fixed(Math.max(...spread(false)), 1)} for the rest`);
want('volume follows volatility', mean(tapes.map((t) => t.heavy)) > 0.3, `correlation of five minutes ${fixed(mean(tapes.map((t) => t.heavy)))}`);
want('auctions matter', mean(tapes.map((t) => t.closing)) > 0.03 && mean(tapes.map((t) => t.closing)) < 0.12, `the closing one is ${fixed(100 * mean(tapes.map((t) => t.closing)), 1)}% of the day and the opening one ${fixed(100 * mean(tapes.map((t) => t.opening)), 1)}%`);
const round = sum(tapes.map((t) => t.round[0])) / sum(tapes.map((t) => t.round[1]));
want('round numbers attract orders', round >= 1.3, `${fixed(round)} times what rests beside them`);
want('leaders lead', correlation(Pairs.sum(markets.map((w) => w.leads))) > correlation(Pairs.sum(markets.map((w) => w.lags))) && correlation(Pairs.sum(markets.map((w) => w.leads))) > 0, `a leader's ten seconds and the others' next thirty ${fixed(correlation(Pairs.sum(markets.map((w) => w.leads))), 3)}, and the other way round ${fixed(correlation(Pairs.sum(markets.map((w) => w.lags))), 3)}`);
want('brokers close positions at the end', mean(tapes.map((t) => Number(t.bump > 1))) > 0.5, `busier than the five minutes before on ${fixed(100 * mean(tapes.map((t) => Number(t.bump > 1))), 0)}% of days, ${fixed(mean(tapes.map((t) => t.bump)))} times as busy on average`);
want('trade adds up', Math.abs(mean(tapes.map((t) => t.turnover)) - 1) < 0.1, `${fixed(mean(tapes.map((t) => t.turnover)))} of a usual day`);

// What the world settles before anyone trades.
const world = worldOf(SEED), from = world.placeOf('2026-12-24'), many = 750, sessions = Array.from({ length: many }, (_, i) => world.session(from + i)), daily = sessions.slice(1).map((s, i) => COMPANIES.map((_, c) => s.closes[c]! - sessions[i]!.closes[c]!)), nights = sessions.slice(1).map((s, i) => COMPANIES.map((_, c) => s.opens[c]! - sessions[i]!.closes[c]!));
const index = daily.map((d) => COMPANIES.reduce((a, c, i) => a + c.weight * d[i]!, 0) / 100), turns = new Pairs();
index.forEach((x, i) => { if (i + 1 < index.length) turns.add(x, sessions[i + 2]!.storm - sessions[i + 1]!.storm); });
want('falls raise volatility', correlation(turns) < 0, `a day's move and the change in the next day's roughness ${fixed(correlation(turns))}`);
const pair = (a: number, b: number) => { const p = new Pairs(); for (const d of daily) p.add(d[a]!, d[b]!); return correlation(p); }, inside: number[] = [], across: number[] = [];
COMPANIES.forEach((a, i) => { COMPANIES.forEach((b, k) => { if (k > i) (a.industry === b.industry ? inside : across).push(pair(i, k)); }); });
want('sectors hold together', mean(inside) - mean(across) >= 0.15, `${fixed(mean(inside))} inside one and ${fixed(mean(across))} across`);
const gaps = COMPANIES.map((_, c) => sum(nights.map((n) => n[c]! ** 2)) / sum(daily.map((d) => d[c]! ** 2)));
want('overnight gaps', mean(gaps) > 0.15 && mean(gaps) < 0.4, `${fixed(100 * mean(gaps), 0)}% of the movement from close to close`);
finish();
