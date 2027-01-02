/**
 * How believable the market is: the plan's tests of the tape, over many simulated days. Usage: node scripts/believable.ts [days] [--check]
 * A day is one session of every company, each in a market of its own, and a few sessions of the whole market for what only that can show.
 * The tests that need options or futures come with those.
 *
 * A long run is done in parts. `--part=3/20 --into=folder` works out one of twenty and keeps it, and `--from=folder` reads them all back.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MinuteBars, type Bar } from '../src/bars.ts';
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

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

/** Days that one world is asked for. A long run goes through many worlds, so that no one of them has to last for a century. */
const STRETCH = 12;
const MINUTE = 60, MINUTES = (HOURS.closes - HOURS.opens) / MINUTE, LAGS = 30, SEED = 'believable';
/** Sums over pairs of numbers, which give their correlation. */
class Pairs { n = 0; x = 0; y = 0; xx = 0; yy = 0; xy = 0;
  add(x: number, y: number) { this.n++; this.x += x; this.y += y; this.xx += x * x; this.yy += y * y; this.xy += x * y; }
  static sum(all: Pairs[]) { const s = new Pairs(); for (const p of all) { s.n += p.n; s.x += p.x; s.y += p.y; s.xx += p.xx; s.yy += p.yy; s.xy += p.xy; } return s; }
}
const correlation = ({ n, x, y, xx, yy, xy }: Pairs) => (n * xy - x * y) / Math.sqrt((n * xx - x * x) * (n * yy - y * y));
const middleOf = (m: Market, t: Ticker) => { const q = m.view.quote(t); return q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last; };

interface Tape { company: number; squares: number; fourths: number; n: number; lags: number[]; tame: number[]; clusters: Pairs; heavy: number; flow: Pairs; first: number; final: number; spread: number; closing: number; opening: number; round: [number, number]; bump: number; turnover: number; trades: number; strays: number[] }
/**
 * Minutes whose highest or lowest trade lies this far, in usual days of the company, beyond where they began and ended and beyond the
 * minutes on either side. Real minutes of these fifty companies, from 2025 and 2026, have the other numbers in a thousand days.
 */
const STRAYS = [0.3, 0.5, 1], REAL_STRAYS = [14.5, 2.9, 0.5];
function straysOf(bars: readonly Bar[], usual: number): number[] {
  const far = bars.slice(1, -1).flatMap((b, i) => { const p = bars[i]!, q = bars[i + 2]!; return [Math.log(b.high / Math.max(b.open, b.close, p.high, q.high)) / usual, Math.log(Math.min(b.open, b.close, p.low, q.low) / b.low) / usual]; });
  return STRAYS.map((s) => far.filter((x) => x > s).length);
}
/** Which world a job is in, and which of its sessions. */
const worldFor = (name: string, job: number, days: number) => { const stretch = days * COMPANIES.length, n = Math.floor(job / stretch), seed = n ? `${name} ${n + 1}` : name; return { seed, ...sessionOf(seed, job % stretch) }; };
/** One company through one whole day, with its news. */
function tape(job: number): Tape {
  const company = job % COMPANIES.length, { id, volatility } = COMPANIES[company]!, { seed, date, session } = worldFor(SEED, job, STRETCH), m = makeDay({ ruleset: RULESET, seed, date, wire: 'normal' }, { companies: [id], whole: true, checkpoints: false });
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
  const bars = new MinuteBars(date);
  for (const t of m.view.trades(id, 0)) bars.add(t.tick, t.px, t.qty);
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
    closing: (q.volume - traded) / q.volume, opening: opening / q.volume, round, bump: span(SQUARE_OFF, HOURS.closes) / span(SQUARE_OFF - (HOURS.closes - SQUARE_OFF), SQUARE_OFF), turnover: q.value / 100 / (COMPANIES[company]!.turnover * session.busy[company]!), trades: ways.length, strays: straysOf(bars.bars, volatility),
  };
}

const SHARES = [0.01, 0.04, 0.16];
/** How far one large order has moved the price by the time it is done, in the company's usual days: half of what lies between a day with it and a day with its opposite. */
function program(job: number): number[] {
  const company = job % COMPANIES.length, { id, volatility } = COMPANIES[company]!, { seed, date, session, place } = worldFor(`${SEED} programs`, job, STRETCH), today = (share: number) => Math.round(share * COMPANIES[company]!.turnover * 100 / COMPANIES[company]!.level * session.busy[company]!);
  const run = (share: number, way: Way) => {
    const order: Program = { id: 999_999, who: 0, company: 0, way, why: 'risk', style: 'steady', total: today(share), began: place, sessions: 1, before: 0, day: 1, today: today(share) };
    const m = makeDay({ ruleset: RULESET, seed, date, wire: 'normal' }, { companies: [id], whole: true, checkpoints: false, extra: [order] }), { until } = open(m).state.crowds[0]!.hands.works.at(-1)!;
    // The price is averaged over the last few minutes of the order's hours, so that one moment says less.
    m.step(until - 300);
    let sum = 0;
    for (let i = 0; i < 12; i++) { m.step(30); sum += Math.log(middleOf(m, id)) / 12; }
    return sum;
  };
  return SHARES.map((share) => (run(share, 1) - run(share, -1)) / 2 / (volatility * session.storms[company]! * Math.sqrt(LOADS[company]!.day)));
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
const only = option('only'), when = (part: string, n: number) => (only === undefined || only === part ? n : 0);
const days = daysAsked(12), programs = when('impact', Math.min(1500, days * COMPANIES.length >> 1)), wholes = when('whole', Math.max(4, Math.min(40, days >> 2))), jobs = when('tapes', days * COMPANIES.length);
type Done = { tape: Tape } | { program: number[] } | { whole: ReturnType<typeof whole> };
const work = (i: number): Done => (i < jobs ? { tape: tape(i) } : i < jobs + programs ? { program: program(i - jobs) } : { whole: whole(i - jobs - programs) }), total = jobs + programs + wholes;
const [part, parts] = (option('part') ?? '1/1').split('/').map(Number) as [number, number], from = option('from'), into = option('into');
let done: Done[];
if (from) {
  const files = readdirSync(from).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(from, f), 'utf8')) as { ruleset: number; total: number; at: number[]; done: Done[] });
  if (files.some((f) => f.ruleset !== RULESET || f.total !== total)) throw new RangeError('Those parts are from another ruleset or another number of days');
  done = new Array<Done>(total);
  for (const f of files) f.at.forEach((i, k) => { done[i] = f.done[k]!; });
  const have = Object.keys(done).length;
  if (have < total) console.log(`Only ${have} of ${total} jobs are there\n`);
  done = done.filter((d) => d !== undefined);
} else {
  const at = Array.from({ length: total }, (_, i) => i).filter((i) => i % parts === part - 1);
  done = await onEveryCore<Done>(import.meta.url, at.length, (k) => work(at[k]!));
  if (into) {
    mkdirSync(into, { recursive: true });
    writeFileSync(join(into, `part-${part}-of-${parts}.json`), JSON.stringify({ ruleset: RULESET, total, at, done }));
    console.log(`Part ${part} of ${parts} is done: ${at.length} jobs`);
    process.exit(0);
  }
}
const tapes = done.flatMap((d) => ('tape' in d ? [d.tape] : [])), pushes = done.flatMap((d) => ('program' in d ? [d.program] : [])), markets = done.flatMap((d) => ('whole' in d ? [d.whole] : []));
const { want, done: finish } = report(), sum = (x: number[]) => x.reduce((a, b) => a + b, 0), fixed = (x: number, n = 2) => x.toFixed(n);

/** A figure from everything there is, and how sure it is: the same one is taken from ten separate tenths, and how much those differ says how far off all of it may be. */
function sure<T>(all: readonly T[], of: (some: T[]) => number): { is: number; wide: number; says: (digits?: number, times?: number) => string } {
  const tenths = Array.from({ length: 10 }, (_, k) => all.slice(Math.floor(k * all.length / 10), Math.floor((k + 1) * all.length / 10))), each = tenths.map(of).filter(Number.isFinite), m = mean(each);
  const is = of([...all]), wide = 2.26 * Math.sqrt(sum(each.map((x) => (x - m) ** 2)) / (each.length - 1) / each.length);
  return { is, wide, says: (digits = 2, times = 1) => `${fixed(is * times, digits)} give or take ${fixed(wide * times, digits)}` };
}
/** A figure of each company, and then the average of those. */
const companies = (of: (all: Tape[]) => number) => (some: Tape[]): number => {
  const by = COMPANIES.map((): Tape[] => []);
  for (const t of some) by[t.company]!.push(t);
  return mean(by.filter((all) => all.length).map(of));
};
const average = (of: (t: Tape) => number) => (some: Tape[]): number => mean(some.map(of));

console.log(`${days} days of every company, ${programs} large orders, ${wholes} days of the whole market. Every interval holds the true figure nineteen times in twenty\n`);
if (tapes.length) {
  const tails = (all: Tape[]) => sum(all.map((t) => t.fourths)) * sum(all.map((t) => t.n)) / sum(all.map((t) => t.squares)) ** 2 - 3, kurtosis = sure(tapes, companies(tails));
  want('fat tails', kurtosis.is > 3, `excess kurtosis of a minute ${kurtosis.says(1)}`);
  const lag = (k: number) => companies((all) => sum(all.map((t) => t.lags[k]!)) / sum(all.map((t) => t.squares))), acf = Array.from({ length: LAGS }, (_, k) => lag(k)(tapes)), at = acf.reduce((a, x, k) => (k > 0 && Math.abs(x) > Math.abs(acf[a]!) ? k : a), 1);
  want('no easy prediction', Math.abs(acf[at]!) < 0.05 && Math.abs(acf[0]!) < 0.05, `a minute and the next ${sure(tapes, lag(0)).says(3)}, and the furthest from nothing at 2 to ${LAGS} minutes is ${sure(tapes, lag(at)).says(3)}, at ${at + 1}`);
  console.log(`       the same at ${[1, 2, 3, 5, 10, 20, 30].map((k) => `${k}: ${fixed(acf[k - 1]!, 3)}`).join('  ')}`);
  console.log(`       and with every jump cut short ${[1, 2, 3, 5, 10, 20, 30].map((k) => `${k}: ${fixed(companies((all) => sum(all.map((t) => t.tame[k]!)) / sum(all.map((t) => t.tame[0]!)))(tapes), 3)}`).join('  ')}`);
  console.log(`       a minute moves ${fixed(Math.sqrt(sum(tapes.map((t) => t.squares)) / sum(tapes.map((t) => t.n))))} times what the day's move would spread over its minutes`);
  const clusters = sure(tapes, companies((all) => correlation(Pairs.sum(all.map((t) => t.clusters)))));
  want('volatility clusters', clusters.is > 0.1, `five-minute moves an hour apart ${clusters.says(3)}`);
  const first = sure(tapes, average((t) => t.first)), final = sure(tapes, average((t) => t.final));
  want('a busy open and close', first.is >= 1.5 && final.is >= 1.5, `${first.says()} and ${final.says()} times an average half hour`);
  const flow = sure(tapes, companies((all) => correlation(Pairs.sum(all.map((t) => t.flow)))));
  want('flow persists', flow.is > 0.05, `the way of trades fifty apart ${flow.says(3)}`);
  const busy = new Set([...COMPANIES].sort((a, b) => b.turnover - a.turnover).slice(0, 20).map((c) => c.id)), isBusy = (t: Tape) => busy.has(COMPANIES[t.company]!.id), tight = sure(tapes.filter(isBusy), average((t) => t.spread)), rest = COMPANIES.flatMap(({ id }, i) => (busy.has(id) ? [] : [mean(tapes.filter((t) => t.company === i).map((t) => t.spread))]));
  want('tight spreads', tight.is <= 2 && Math.max(...rest) < 5, `${tight.says()} ticks for the twenty busiest, and at most ${fixed(Math.max(...rest), 1)} for the rest`);
  const heavy = sure(tapes, average((t) => t.heavy));
  want('volume follows volatility', heavy.is > 0.3, `correlation of five minutes ${heavy.says(3)}`);
  const closing = sure(tapes, average((t) => t.closing));
  want('auctions matter', closing.is > 0.03 && closing.is < 0.12, `the closing one is ${closing.says(1, 100)}% of the day and the opening one ${sure(tapes, average((t) => t.opening)).says(1, 100)}%`);
  const round = sure(tapes, (some) => sum(some.map((t) => t.round[0])) / sum(some.map((t) => t.round[1])));
  want('round numbers attract orders', round.is >= 1.3, `${round.says()} times what rests beside them`);
  const bump = sure(tapes, average((t) => Number(t.bump > 1)));
  want('brokers close positions at the end', bump.is > 0.5, `busier than the five minutes before on ${bump.says(0, 100)}% of days, ${sure(tapes, average((t) => t.bump)).says()} times as busy on average`);
  const strays = STRAYS.map((_, k) => sure(tapes, average((t) => 1000 * t.strays[k]!)));
  want('no price strays for a moment', strays[0]!.is < 2 * REAL_STRAYS[0]!, `in a thousand days of a company, ${STRAYS.map((s, k) => `${strays[k]!.says(1)} minutes go astray by ${s} usual days, against ${fixed(REAL_STRAYS[k]!, 1)} in real ones`).join(', ')}`);
  const adds = sure(tapes, average((t) => t.turnover));
  want('trade adds up', Math.abs(adds.is - 1) < 0.1, `${adds.says()} of a usual day`);
}
if (pushes.length) {
  const impact = SHARES.map((_, k) => about(pushes.map((p) => p[k]!))), ratios = [1, 2].map((k) => sure(pushes, (some) => mean(some.map((p) => p[k]!)) / mean(some.map((p) => p[k - 1]!))));
  want('impact grows as a square root', ratios.every((x) => x.is > 1.4 && x.is < 2.6), `orders of 1, 4 and 16% of a day move it ${impact.map(([x, wide]) => `${fixed(x, 3)} give or take ${fixed(wide, 3)}`).join(', ')} usual days, so four times as much moves it ${ratios.map((x) => x.says()).join(' and ')} times as far`);
}
if (markets.length) {
  const leads = sure(markets, (some) => correlation(Pairs.sum(some.map((w) => w.leads)))), lags = sure(markets, (some) => correlation(Pairs.sum(some.map((w) => w.lags))));
  want('leaders lead', leads.is > lags.is && leads.is > 0, `a leader's ten seconds and the others' next thirty ${leads.says(3)}, and the other way round ${lags.says(3)}`);
}

// What the world settles before anyone trades, in ten worlds of 500 sessions each.
const worlds = Array.from({ length: 10 }, (_, n) => {
  const world = worldOf(n ? `${SEED} ${n + 1}` : SEED), start = world.placeOf('2026-12-24'), sessions = Array.from({ length: 501 }, (_, i) => world.session(start + i));
  return { sessions, daily: sessions.slice(1).map((s, i) => COMPANIES.map((_, c) => s.closes[c]! - sessions[i]!.closes[c]!)), nights: sessions.slice(1).map((s, i) => COMPANIES.map((_, c) => s.opens[c]! - sessions[i]!.closes[c]!)) };
});
type Lived = (typeof worlds)[number];
const turns = sure(worlds, (some) => correlation(Pairs.sum(some.map(({ sessions, daily }) => { const p = new Pairs(); daily.forEach((d, i) => { if (i + 1 < daily.length) p.add(COMPANIES.reduce((a, c, k) => a + c.weight * d[k]!, 0) / 100, sessions[i + 2]!.storm - sessions[i + 1]!.storm); }); return p; }))));
want('falls raise volatility', turns.is < 0, `a day's move and the change in the next day's roughness ${turns.says()}`);
const together = (is: boolean) => ({ daily }: Lived) => { const all: number[] = []; COMPANIES.forEach((a, i) => { COMPANIES.forEach((b, k) => { if (k > i && (a.industry === b.industry) === is) { const p = new Pairs(); for (const d of daily) p.add(d[i]!, d[k]!); all.push(correlation(p)); } }); }); return mean(all); };
const inside = worlds.map(together(true)), across = worlds.map(together(false)), apart = sure(inside.map((x, i) => x - across[i]!), mean);
want('sectors hold together', apart.is >= 0.15, `${fixed(mean(inside))} inside one and ${fixed(mean(across))} across, which is ${apart.says()} apart`);
const gaps = sure(worlds, (some) => mean(some.map(({ daily, nights }) => mean(COMPANIES.map((_, c) => sum(nights.map((n) => n[c]! ** 2)) / sum(daily.map((d) => d[c]! ** 2)))))));
want('overnight gaps', gaps.is > 0.15 && gaps.is < 0.4, `${gaps.says(0, 100)}% of the movement from close to close`);
finish();
