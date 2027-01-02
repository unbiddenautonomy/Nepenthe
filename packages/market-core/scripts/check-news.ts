/**
 * Measures what news does to prices, always against the ghost. Usage: node scripts/check-news.ts [days] [--check]
 * The plan asks for 200 days of rumours, 500 of stories and 1,000 at the press's fastest rate, so `days` is the 200 and the rest scale.
 */
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { HOURS, openGhost, RULESET, type Market, type Ticker } from '../src/index.ts';
import { NEWS } from '../src/news/settings.ts';
import { credibility, PRESS } from '../src/press.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { sessionOf } from './sessions.ts';
import { about, daysAsked, mean, onEveryCore, report } from './workers.ts';

const days = daysAsked(200), DELAYS = [10, 60, 300, 1800, 7500], SOON = DELAYS.indexOf(300), LATER = DELAYS.length - 1;
/** Long enough for any story to be settled and its price to follow. */
const SETTLED = (NEWS.wire.settles[1]! + 1) * NEWS.wire.slot + 1200;
const logMiddle = (m: Market, t: Ticker) => { const q = m.view.quote(t); return Math.log(q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last); };
/** Each kind of day runs on through a world of its own. */
const settings = (seed: string, n: number) => ({ ruleset: RULESET, seed, date: sessionOf(seed, n).date, wire: 'normal' as const });
/** The company a day is about, with others from all through the list for the rest of the day's news. */
const group = (n: number, size: number) => Array.from({ length: size }, (_, i) => COMPANIES[(n + i * 7) % COMPANIES.length]!.id);
/** A company's usual movement on so rough a day. */
const volatility = (id: Ticker, seed: string, n: number) => COMPANIES.find((c) => c.id === id)!.volatility * sessionOf(seed, n).session.storm;

/** The gap a +80 and then a -80 rumour opens, as a share of the company's usual day, on a day with all its other news. */
function rumourDay(n: number): number[][] {
  const companies = group(n, 6), id = companies[0]!, ghost = makeDay(settings('rumour', n), { companies, checkpoints: false });
  ghost.step(HOURS.opens + 600 + (n * 137) % 12_000);
  const told = [80, -80].map((score) => { const m = ghost.fork(); m.submit({ type: 'rumour', ticker: id, score, confidence: 90, credibility: 100, novelty: 100 }); return m; }), gaps: number[][] = [[], []];
  let at = 0;
  for (const delay of DELAYS) {
    for (const m of [ghost, ...told]) m.step(delay - at);
    at = delay;
    told.forEach((m, i) => gaps[i]!.push((logMiddle(m, id) - logMiddle(ghost, id)) / volatility(id, 'rumour', n)));
  }
  return gaps;
}

/** For one settled story: the gap once it is settled, as a share of its full shift. */
function storyDay(n: number) {
  const real = makeDay(settings('story', n), { companies: group(n, 6) }), lines = hidden(real).lines(), reports = lines.filter((l) => l.kind === 'report');
  const long = reports.filter((l) => l.source !== 'notices' && l.tick + SETTLED < HOURS.closes), l = long[n % (long.length || 1)];
  let effect: { true: boolean; share: number; early: number } | undefined;
  if (l) {
    const id = real.view.instruments[l.ticker]!.id, shift = l.story!.way * l.size * NEWS.move * volatility(id, 'story', n);
    const ghost = openGhost(real, () => false, (h) => h.story === l.story!.id), gap = () => (logMiddle(real, id) - logMiddle(ghost, id)) / shift;
    real.step(l.tick); ghost.step(l.tick);
    const early = gap();
    real.step(SETTLED); ghost.step(SETTLED);
    effect = { true: l.story!.true, share: gap(), early: l.early ? early : NaN };
  }
  return { truths: reports.map((r) => r.story!.true), count: lines.length, closest: Math.min(...lines.slice(1).map((x, i) => x.tick - lines[i]!.tick)), effect };
}

/** A visitor printing as fast as the press resets, all day. Gives the share of seconds on which some book lost a side. A halt has no quotes, and a price at the edge of its band has one side by rule, so neither counts. */
function pressedDay(n: number): number {
  const companies = group(n, 2), id = companies[0]!, m = makeDay(settings('pressed', n), { companies, checkpoints: false }), sent: { tick: number; way: number; ticker: string }[] = [];
  m.step(HOURS.opens + 1);
  let bare = 0, seconds = 0;
  for (let second = 0; m.view.tick < HOURS.closes; second++) {
    if (second % PRESS.reset === 0) {
      const { tick } = m.view, way = n % 3 === 0 ? 1 : n % 3 === 1 ? -1 : sent.length % 2 ? 1 : -1;
      m.submit({ type: 'rumour', ticker: id, score: 100 * way, confidence: 100, credibility: credibility(sent, tick, id, way), novelty: 100 });
      sent.push({ tick, way, ticker: id });
    }
    m.step(1);
    if (m.view.tick >= HOURS.closes || m.view.phase !== 'trading') continue;
    seconds++;
    if (companies.some((t) => { const { bid, ask, last, bandLow, bandHigh } = m.view.quote(t), near = last * 0.0025; return (!bid && last > bandLow + near) || (!ask && last < bandHigh - near); })) bare++;
  }
  return bare / seconds;
}

const all = await onEveryCore(import.meta.url, days * 5, (i) => ({ rumour: i < days ? rumourDay(i) : undefined, story: i < days * 2.5 ? storyDay(i) : undefined, pressed: pressedDay(i) }));
const { want, done } = report(), percent = ([m, w]: [number, number]) => `${(100 * m).toFixed(1)}±${(100 * w).toFixed(1)}%`;

const rumours = all.flatMap((a) => (a.rumour ? [a.rumour] : [])), [good, bad] = [0, 1].map((k) => DELAYS.map((_, j) => about(rumours.map((r) => r[k]![j]!)))) as [[number, number][], [number, number][]];
console.log(`A rumour at full credibility over ${rumours.length} days, as a share of the company's usual day, after ${DELAYS.join(', ')} s\n  +80: ${good.map(percent).join('  ')}\n  -80: ${bad.map(percent).join('  ')}`);
const [up, down] = [good[SOON]!, bad[SOON]!];
want('good news lifts', up[0] - up[1] > 0, `${percent(up)} after five minutes`);
want('bad news mirrors it', down[0] + down[1] < 0 && Math.abs(up[0] + down[0]) < up[1] + down[1] + 0.05, `${percent(down)} after five minutes`);
want('rumours fade', good[LATER]![0] < up[0] / 2 && bad[LATER]![0] > down[0] / 2, `${(100 * good[LATER]![0] / up[0]).toFixed(0)}% and ${(100 * bad[LATER]![0] / down[0]).toFixed(0)}% of it is left after two hours`);

const stories = all.flatMap((a) => (a.story ? [a.story] : [])), effects = stories.flatMap((s) => (s.effect ? [s.effect] : []));
// Reading a day's stories needs no trading, and a few hundred days are too few to tell a record of 50% from one of 48%.
const told = Array.from({ length: 5000 }, (_, i) => hidden(makeDay(settings('told', i), { crowd: null, companies: group(i, 6) })).lines()).flatMap((l) => l.filter((x) => x.kind === 'report'));
console.log(`\n${mean(stories.map((s) => s.truths.filter(Boolean).length)).toFixed(1)} true and ${mean(stories.map((s) => s.truths.filter((t) => !t).length)).toFixed(1)} false stories a day`);
for (const [source, record] of [['notices', 1], ['wire', 0.9], ['talk', 0.5]] as const) {
  const mine = told.filter((t) => t.source === source), share = mean(mine.map((t) => Number(t.story!.true)));
  want(`${source} record`, Math.abs(share - record) <= 0.02, `${(100 * share).toFixed(1)}% true of ${mine.length}, set to ${100 * record}%`);
}
const held = about(effects.filter((e) => e.true).map((e) => e.share)), gone = about(effects.filter((e) => !e.true).map((e) => e.share)), early = about(effects.map((e) => e.early).filter((x) => !Number.isNaN(x)));
want('confirmed stories stand', held[0] >= 0.8, `${percent(held)} of the full shift once they are settled`);
want('denied stories are given back', Math.abs(gone[0]) < 0.2, `${percent(gone)} of the full shift once they are settled`);
console.log(`       leaks move the price ${percent(early)} of the full shift before the headline`);
const counts = stories.map((s) => s.count), closest = Math.min(...stories.map((s) => s.closest));
want('lines a day', Math.min(...counts) >= 16 && Math.max(...counts) <= NEWS.wire.density.normal.most, `${Math.min(...counts)} to ${Math.max(...counts)}, ${mean(counts).toFixed(1)} on average`);
want('lines apart', closest >= NEWS.wire.gap, `never closer than ${closest} seconds`);

const quoted = 1 - mean(all.map((a) => a.pressed));
want('books stay quoted', quoted >= 0.999, `both sides on ${(100 * quoted).toFixed(3)}% of seconds over ${all.length} days of a visitor printing every ${PRESS.reset / 60} minutes`);
done();
