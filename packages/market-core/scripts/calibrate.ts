/**
 * Measures the crowd in each of the fifty companies, on days with no news. Usage: node scripts/calibrate.ts [days] [--check]
 * `--check` stops with an error when a target is missed, which is how the build runs it. The fuller tests of realism come with slice 17.
 */
import { hidden } from '../src/hidden.ts';
import { HOURS, openGhost, RULESET, type Market, type Ticker } from '../src/index.ts';
import { makeDay } from '../src/day.ts';
import { LOADS } from '../src/world/loads.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { sessionOf } from './sessions.ts';
import { about, daysAsked, mean, onEveryCore, report } from './workers.ts';

const MINUTE = 60, OPEN_TICKS = HOURS.closes - HOURS.opens;
interface Quiet {
  company: number; /** These three against the company's usual ones on so rough a day. */ move: number; gap: number; /** The gap the auction found against the one in the hidden value. */ found: number;
  spread: number; bare: number; trades: number; turnover: number; opening: number; closing: number;
  /** Sums for the correlation of one-minute returns: r², r·next, r⁴, and how many. */
  returns: number[];
}
interface Hit { best: number; qty: number; /** Gap to the ghost the way of the order, in usual seconds' moves, at each tick asked for. */ gap: number[]; cost: number }

const middleOf = (m: Market, t: Ticker) => { const q = m.view.quote(t); return q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last; };
/** Each job has a company and a session of its own. */
function quietDay(seed: string, job: number) {
  const company = job % COMPANIES.length, { id, volatility, turnover } = COMPANIES[company]!, { date, session } = sessionOf(seed, job);
  const market = makeDay({ ruleset: RULESET, seed, date, wire: 'normal', off: ['stories', 'mill', 'fixtures'] }, { companies: [id] });
  return { company, id, market, move: volatility * session.storms[company]!, turnover: turnover * session.busy[company]!, /** What its own results, told after the last close, added to the night. */ evening: session.evening[company]! };
}

function quiet(job: number): Quiet {
  const { company, id, market: m, move, turnover, evening } = quietDay('quiet', job), { tick, previousClose } = m.view.instruments[0]!, { day: share } = LOADS[company]!, day = move * Math.sqrt(share), night = move * Math.sqrt(1 - share);
  m.step(HOURS.opens);
  const { open, volume: opening } = m.view.quote(id), fair = hidden(m).fair(id), path = [open], spreads: number[] = [];
  let bare = 0;
  for (let t = 1; t <= OPEN_TICKS; t++) {
    m.step(1);
    const q = m.view.quote(id);
    if (!q.bid || !q.ask) bare++; else spreads.push((q.ask - q.bid) / tick);
    if (t % MINUTE === 0) path.push(middleOf(m, id));
  }
  const before = m.view.quote(id), r = path.slice(1).map((p, i) => Math.log(p / path[i]!));
  m.step(Infinity);
  const after = m.view.quote(id), returns = [0, 0, 0, r.length];
  r.forEach((x, i) => { returns[0]! += x * x; returns[2]! += x ** 4; if (i) returns[1]! += x * r[i - 1]!; });
  spreads.sort((a, b) => a - b);
  return {
    company, move: Math.log(path.at(-1)! / open) / day, gap: (Math.log(open / previousClose) - evening) / night, found: Math.log(open / fair) / night, spread: spreads[spreads.length >> 1]!, bare: bare / OPEN_TICKS,
    trades: m.view.trades(id, 0).length, turnover: after.value / 100 / turnover, opening: opening / after.volume, closing: (after.volume - before.volume) / after.volume, returns,
  };
}

const LOOKS = [2, 10, 60, 300, 1200];
/** One order ten times the best quote's size, and the same day without it. */
function hit(job: number): Hit {
  const { company, id, market: real, move } = quietDay('hit', job), way = job % (2 * COMPANIES.length) < COMPANIES.length ? 1 : -1, second = real.view.instruments[0]!.previousClose * move * Math.sqrt(LOADS[company]!.day / OPEN_TICKS);
  real.step(HOURS.opens + 1800 + job * 97 % 12_000);
  const q = real.view.quote(id), best = way === 1 ? q.askQty : q.bidQty, before = middleOf(real, id);
  real.submit({ type: 'order', ticker: id, side: way === 1 ? 'buy' : 'sell', kind: 'market', qty: best * 10 });
  const ghost = openGhost(real, () => true), gap: number[] = [];
  let at = 0;
  for (const look of LOOKS) { real.step(look - at); ghost.step(look - at); at = look; gap.push((middleOf(real, id) - middleOf(ghost, id)) * way / second); }
  const fills = real.view.fills(0), qty = fills.reduce((a, f) => a + f.qty, 0);
  return { best, qty, gap, cost: qty ? (fills.reduce((a, f) => a + f.px * f.qty, 0) / qty - before) * way / second : 0 };
}

const days = daysAsked(20), done = await onEveryCore(import.meta.url, days * COMPANIES.length, (i) => ({ quiet: quiet(i), hit: hit(i) }));
const { want, done: finish } = report(), root = (x: number[]) => Math.sqrt(mean(x.map((v) => v * v)));

console.log(`${days} days of each company with no news\n`);
console.log('company       day/target  gap/target  spread   turnover/target  trades  opening  closing  minute lag  kurtosis');
const rows = COMPANIES.map((c, i) => {
  const d = done.filter((x) => x.quiet.company === i).map((x) => x.quiet), sums = [0, 1, 2, 3].map((k) => d.reduce((a, x) => a + x.returns[k]!, 0)) as [number, number, number, number];
  const row = {
    ...c, move: root(d.map((x) => x.move)), gap: root(d.map((x) => x.gap)),
    spread: mean(d.map((x) => x.spread)), traded: d.map((x) => x.turnover).sort((a, b) => a - b)[d.length >> 1]!, trades: mean(d.map((x) => x.trades)), opening: mean(d.map((x) => x.opening)), closing: mean(d.map((x) => x.closing)),
    lag: sums[1] / sums[0], kurtosis: sums[2] * sums[3] / sums[0] ** 2, sums, days: d,
  };
  console.log([c.id.padEnd(12), row.move.toFixed(2).padStart(8), row.gap.toFixed(2).padStart(11), row.spread.toFixed(1).padStart(10), row.traded.toFixed(2).padStart(13), row.trades.toFixed(0).padStart(12),
    `${(100 * row.opening).toFixed(1)}%`.padStart(8), `${(100 * row.closing).toFixed(1)}%`.padStart(8), row.lag.toFixed(3).padStart(10), row.kurtosis.toFixed(2).padStart(9)].join(' '));
  return row;
});

const all = rows.flatMap((r) => r.days), busy = new Set([...COMPANIES].sort((a, b) => b.turnover - a.turnover).slice(0, 20).map((c) => c.id)), wide = (is: boolean) => rows.filter((r) => busy.has(r.id) === is);
const range = (x: number[], digits = 2) => `${Math.min(...x).toFixed(digits)} to ${Math.max(...x).toFixed(digits)}`, move = root(rows.map((r) => r.move)), gap = root(rows.map((r) => r.gap));
console.log('');
want('a day moves as far as it should', Math.abs(move - 1) <= 0.1, `${move.toFixed(3)} of the target over all fifty`);
want('and so does a night', Math.abs(gap - 1) <= 0.1, `${gap.toFixed(3)} of the target`);
want('the opening auction finds the price', root(all.map((d) => d.found)) < 0.1, `off by ${(100 * root(all.map((d) => d.found))).toFixed(1)}% of a usual gap`);
want('spreads of the twenty busiest', mean(wide(true).map((r) => r.spread)) <= 2.5, `${range(wide(true).map((r) => r.spread), 1)} ticks, ${mean(wide(true).map((r) => r.spread)).toFixed(1)} on average`);
want('spreads of the rest', Math.max(...wide(false).map((r) => r.spread)) < 5.5, `${range(wide(false).map((r) => r.spread), 1)} ticks, ${mean(wide(false).map((r) => r.spread)).toFixed(1)} on average`);
want('both sides quoted', mean(all.map((d) => d.bare)) < 0.001, `on ${(100 * (1 - mean(all.map((d) => d.bare)))).toFixed(3)}% of seconds`);
want('turnover', rows.every((r) => Math.abs(r.traded - 1) < 0.4), `${range(rows.map((r) => r.traded))} of each company's usual day`);
want('auctions', mean(rows.map((r) => r.closing)) > 0.03 && mean(rows.map((r) => r.closing)) < 0.12, `the closing one is ${(100 * mean(rows.map((r) => r.closing))).toFixed(1)}% of the day and the opening one ${(100 * mean(rows.map((r) => r.opening))).toFixed(1)}%`);
const lag = rows.reduce((a, r) => a + r.sums[1] / r.sums[0], 0) / rows.length;
want('one minute says little of the next', Math.abs(lag) < 0.1, `correlation ${lag.toFixed(3)}. In 391 real days it was -0.04, from -0.07 to -0.02 for single companies`);

const hits = done.map((d) => d.hit), at = (i: number) => about(hits.map((h) => h.gap[i]!)), [peak, wide95] = at(0), later = at(LOOKS.indexOf(300))[0];
console.log(`\nAn order ten times the best quote paid ${mean(hits.map((h) => h.cost)).toFixed(1)} usual seconds' moves from the middle`);
console.log(`Gap to the ghost in the same measure after ${LOOKS.join(', ')} s: ${LOOKS.map((_, i) => at(i).map((x) => x.toFixed(2)).join('±')).join('  ')}`);
want('a large order moves the price', peak - wide95 >= 2, `${peak.toFixed(1)} usual seconds' moves, give or take ${wide95.toFixed(1)}`);
want('and some of it comes back', 1 - later / peak >= 0.3, `${(100 * (1 - later / peak)).toFixed(0)}% within five minutes`);
finish();
