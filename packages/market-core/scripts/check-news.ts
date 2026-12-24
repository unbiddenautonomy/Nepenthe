/**
 * Measures what news does to prices, always against the ghost. Usage: node scripts/check-news.ts [days] [--check]
 * The plan asks for 200 days of rumours, 500 of stories and 1,000 at the press's fastest rate, so `days` is the 200 and the rest scale.
 */
import { hidden } from '../src/hidden.ts';
import { DAY_TICKS, openDay, openGhost, RULESET, TICKERS, type Market, type System, type Ticker } from '../src/index.ts';
import { credibility, PRESS } from '../src/press.ts';
import { about, daysAsked, mean, onEveryCore, report } from './workers.ts';

const days = daysAsked(200), DELAYS = [2, 5, 10, 20, 45, 120];
const logMiddle = (m: Market, t: Ticker) => { const q = m.view.quote(t); return Math.log((q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last)); };
const day = (seed: string, off: System[] = []) => ({ ruleset: RULESET, seed, wire: 'normal' as const, off });

/** The percent gap a +80 and then a -80 rumour opens, on a ticker of average volatility, in a day with all its other news. */
function rumourDay(n: number): number[][] {
  const { id, volatility } = TICKERS[n % TICKERS.length]!;
  return [80, -80].map((score) => {
    const real = openDay(day(`rumour-${n}`));
    real.step(900 + (n * 37) % 1200);
    const ghost = openGhost(real, () => true);
    real.submit({ type: 'rumour', ticker: id, score, confidence: 90, credibility: 100, novelty: 100 });
    let at = 0;
    return DELAYS.map((s) => { real.step((s - at) * 10); ghost.step((s - at) * 10); at = s; return 100 * (logMiddle(real, id) - logMiddle(ghost, id)) / volatility; });
  });
}

/** For one settled story: the gap two minutes after its report, as a share of its full shift. */
function storyDay(n: number) {
  const settings = day(`story-${n}`), real = openDay(settings), lines = hidden(real).lines();
  const reports = lines.filter((l) => l.kind === 'report'), truths = reports.map((l) => l.story!.true);
  const gaps = lines.slice(1).map((l, i) => l.tick - lines[i]!.tick), count = lines.length + 2;
  const long = reports.filter((l) => l.source !== 'notices' && l.tick + 1200 <= DAY_TICKS), l = long[n % (long.length || 1)];
  let effect: { true: boolean; share: number; early: number } | undefined;
  if (l) {
    const { id, volatility } = TICKERS[l.ticker]!, shift = l.story!.way * l.size * volatility / 100;
    const ghost = openGhost(real, () => false, (h) => h.story === l.story!.id);
    real.step(l.tick); ghost.step(l.tick);
    const early = (logMiddle(real, id) - logMiddle(ghost, id)) / shift;
    real.step(1200); ghost.step(1200);
    effect = { true: l.story!.true, share: (logMiddle(real, id) - logMiddle(ghost, id)) / shift, early: l.early ? early : NaN };
  }
  return { truths, count, closest: Math.min(...gaps), effect };
}

/** A visitor printing as fast as the press resets, all day. Gives the share of ticks on which some book lost a side. */
function pressedDay(n: number): number {
  const m = openDay(day(`pressed-${n}`)), { id } = TICKERS[n % TICKERS.length]!, sent: { tick: number; way: number; ticker: string }[] = [];
  let bare = 0;
  while (m.view.tick < DAY_TICKS) {
    if (m.view.tick % PRESS.reset === 0) {
      const way = n % 3 === 0 ? 1 : n % 3 === 1 ? -1 : (m.view.tick / PRESS.reset) % 2 ? 1 : -1;
      m.submit({ type: 'rumour', ticker: id, score: 100 * way, confidence: 100, credibility: credibility(sent, m.view.tick, id, way), novelty: 100 });
      sent.push({ tick: m.view.tick, way, ticker: id });
    }
    m.step(1);
    if (TICKERS.some((t) => { const q = m.view.quote(t.id); return !q.bid || !q.ask; })) bare++;
  }
  return bare / DAY_TICKS;
}

const all = await onEveryCore(import.meta.url, days * 5, (i) => ({
  rumour: i < days ? rumourDay(i) : undefined, story: i < days * 2.5 ? storyDay(i) : undefined, pressed: pressedDay(i),
}));
const { want, done } = report(), percent = ([m, w]: [number, number]) => `${m.toFixed(2)}±${w.toFixed(2)}%`;

const rumours = all.flatMap((a) => (a.rumour ? [a.rumour] : [])), [good, bad] = [0, 1].map((k) => DELAYS.map((_, j) => about(rumours.map((r) => r[k]![j]!)))) as [[number, number][], [number, number][]];
console.log(`A rumour at full credibility over ${rumours.length} days, at ${DELAYS.join(', ')} s\n  +80: ${good.map(percent).join('  ')}\n  -80: ${bad.map(percent).join('  ')}`);
want('good news lifts', good[2]![0] - good[2]![1] > 0, `${percent(good[2]!)} at 10 seconds`);
want('bad news mirrors it', bad[2]![0] + bad[2]![1] < 0 && Math.abs(good[2]![0] + bad[2]![0]) < good[2]![1] + bad[2]![1] + 0.1, `${percent(bad[2]!)} at 10 seconds`);
want('rumours fade', good[5]![0] < good[2]![0] / 2 && bad[5]![0] > bad[2]![0] / 2, `${(100 * good[5]![0] / good[2]![0]).toFixed(0)}% and ${(100 * bad[5]![0] / bad[2]![0]).toFixed(0)}% of it is left after two minutes`);

const stories = all.flatMap((a) => (a.story ? [a.story] : [])), effects = stories.flatMap((s) => (s.effect ? [s.effect] : []));
// Reading a day's stories needs no trading, and 500 days are too few to tell a record of 50% from one of 48%.
const told = Array.from({ length: 5000 }, (_, i) => hidden(openDay(day(`told-${i}`))).lines()).flatMap((l) => l.filter((x) => x.kind === 'report'));
console.log(`\n${mean(stories.map((s) => s.truths.filter(Boolean).length)).toFixed(1)} true and ${mean(stories.map((s) => s.truths.filter((t) => !t).length)).toFixed(1)} false stories a day`);
for (const [source, record] of [['notices', 1], ['wire', 0.9], ['talk', 0.5]] as const) {
  const mine = told.filter((t) => t.source === source), share = mean(mine.map((t) => Number(t.story!.true)));
  want(`${source} record`, Math.abs(share - record) <= 0.02, `${(100 * share).toFixed(1)}% true of ${mine.length}, set to ${100 * record}%`);
}
const held = about(effects.filter((e) => e.true).map((e) => 100 * e.share)), gone = about(effects.filter((e) => !e.true).map((e) => 100 * e.share)), early = about(effects.map((e) => 100 * e.early).filter((x) => !Number.isNaN(x)));
want('confirmed stories stand', held[0] >= 80, `${percent(held)} of the full shift after two minutes`);
want('denied stories are given back', Math.abs(gone[0]) < 20, `${percent(gone)} of the full shift after two minutes`);
console.log(`       leaks move the price ${percent(early)} of the full shift before the headline`);
const counts = stories.map((s) => s.count);
want('lines a day', Math.min(...counts) >= 16 && Math.max(...counts) <= 24, `${Math.min(...counts)} to ${Math.max(...counts)}, ${mean(counts).toFixed(1)} on average, with the two results`);
want('lines apart', Math.min(...stories.map((s) => s.closest)) >= 80, `never closer than ${(Math.min(...stories.map((s) => s.closest)) / 10).toFixed(1)} seconds`);

const quoted = 1 - mean(all.map((a) => a.pressed));
want('books stay quoted', quoted >= 0.999, `both sides on ${(100 * quoted).toFixed(3)}% of ticks over ${all.length} days of a visitor printing every ten seconds`);
done();
