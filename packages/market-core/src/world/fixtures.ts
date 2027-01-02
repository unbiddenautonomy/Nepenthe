import { dayNumber, dayOf, fixturesOn, isTradingDay, onOrBefore, type Day } from '../calendar.ts';
import type { Figure } from '../public.ts';
import { stream, type Stream } from '../random.ts';
import { COMPANIES, HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import { causeAt } from './causes.ts';
import { byCause, INDUSTRIES, LOADS } from './loads.ts';
import { pick } from './season.ts';
import { FIXTURES, RESULTS, USUAL } from './settings.ts';

/** What a company tells about a quarter, and what that does to it. */
export interface Report {
  readonly company: number;
  /** The session it is told in, or after when it waits for the close. */
  readonly date: Day; readonly inHours: boolean; readonly tick: Tick;
  readonly growth: Figure; readonly margin: Figure;
  /** In usual days of the company. */
  readonly by: number;
}
/** Something the calendar knew of, printed at its hour. */
export interface Event {
  readonly kind: 'result' | 'policy' | 'budget' | 'sales' | 'outside'; readonly tick: Tick;
  /** Its place among the fifty, or -1 when it is about all of them. */
  readonly company: number;
  readonly way: Way | 0; readonly size: number;
  readonly figures: readonly Figure[];
  /** Industries it names, and which way it pushes them. */
  readonly industries?: readonly { readonly name: string; readonly way: Way }[];
  /** The cause that jumps with it, in its own usual days. */
  readonly cause?: { readonly at: number; readonly by: number };
  /** It was in no calendar. */
  readonly wild?: true;
  /** What it does to belief wears off, and it does nothing to worth. */
  readonly fades?: true;
  /** What it does to each company it reaches, in usual days of the company on a day as rough as this one. */
  readonly moves: readonly { readonly company: number; readonly by: number; readonly linked: boolean }[];
}

const signOf = (x: number): Way => (x < 0 ? -1 : 1);
const sizeFor = (by: number): number => (Math.abs(by) < 1 ? 0.5 : Math.abs(by) < 2.5 ? 1 : 2);
const tenth = (x: number): number => Math.round(x * 10) / 10;
const among = ([from, to]: readonly number[], u: number): Tick => HOURS.opens + Math.round((from! + (to! - from!) * u) * (HOURS.closes - HOURS.opens));

/** The two largest others in each company's industry. */
export const PEERS: readonly (readonly number[])[] = COMPANIES.map((c, at) => COMPANIES.flatMap((o, i) => (o.industry === c.industry && i !== at ? [i] : [])).sort((a, b) => COMPANIES[b]!.weight - COMPANIES[a]!.weight).slice(0, 2));

/** What all fifty tell about one quarter, in the order of the list. */
export function reportsOf(seed: string, ended: Day, tellBy: Day): Report[] {
  const s = RESULTS, first = dayNumber(ended) + s.first, weeks = dayNumber(tellBy) - first;
  const drawn = COMPANIES.map(({ id, industry }, company) => {
    const draws = stream(`${seed} ${ended}`, 'results', id), always = stream(seed, 'usual results', id), [grows, earns] = USUAL[industry]!;
    const at = (s.when as Record<string, number>)[industry] ?? s.when.others, day = dayOf(first + Math.round(weeks * Math.max(0, Math.min(1, at + s.strays * draws.normal()))));
    const inHours = draws.next() < s.inHours && isTradingDay(day), surprise = draws.normal(), better = draws.normal(), by = s.move * (s.growth * surprise + s.margin * better);
    const expects = tenth(grows + 5 * always.normal() + 3 * draws.normal()), keeps = tenth(earns * (1 + 0.15 * always.normal() + 0.03 * draws.normal()));
    return {
      company, date: isTradingDay(day) ? day : onOrBefore(day), inHours, by: Math.max(-s.limit, Math.min(s.limit, by)), luck: draws.next(),
      growth: { what: 'growth', expected: expects, actual: tenth(expects + s.points * surprise) }, margin: { what: 'margin', expected: keeps, actual: tenth(keeps * (1 + s.marginShare * better)) },
    } as const;
  });
  // Only so many fit in one session, and the largest come first. The others wait for the close.
  return drawn.map(({ luck, ...r }) => {
    const mine = drawn.filter((o) => o.inHours && o.date === r.date).sort((a, b) => COMPANIES[b.company]!.weight - COMPANIES[a.company]!.weight).slice(0, s.most).sort((a, b) => a.company - b.company), place = mine.findIndex((o) => o.company === r.company);
    if (place < 0) return { ...r, inHours: false, tick: HOURS.closing.ends };
    const [from, to] = s.hours, room = s.apart / (HOURS.closes - HOURS.opens), wide = (to! - from! - room * (mine.length - 1)) / mine.length, starts = from! + place * (wide + room);
    return { ...r, tick: among([starts, starts + wide], luck) };
  });
}

/** A report as it is printed while the exchange is open. */
function resultLine(r: Report, storm: number): Event {
  const by = r.by * (1 - RESULTS.slow) / storm;
  return {
    kind: 'result', tick: r.tick, company: r.company, way: Math.abs(r.by) < 0.35 ? 0 : signOf(r.by), size: sizeFor(r.by), figures: [r.growth, r.margin],
    moves: [{ company: r.company, by, linked: false }, ...PEERS[r.company]!.map((company) => ({ company, by: by * RESULTS.peers, linked: true }))],
  };
}

interface Push { causes?: readonly (readonly [number, number])[]; market?: number; industries?: readonly number[]; own?: readonly number[] }
/** What a push on all of the market does to each company, in its usual days. */
export function pushed({ causes = [], market = 0, industries, own }: Push, storm: number, tight: number): Event['moves'] {
  return COMPANIES.map(({ volatility }, company) => {
    const load = LOADS[company]!, sum = load.market * tight * market + load.shared * (industries?.[load.industry] ?? 0) + load.own * (own?.[company] ?? 0) + causes.reduce((a, [at, by]) => a + byCause(load, at, tight) * by, 0);
    return { company, by: sum / volatility / storm, linked: false };
  }).filter((m) => m.by !== 0);
}
const atLeast = (draws: Stream, [least, differs]: readonly number[]): number => least! + differs! * Math.abs(draws.normal());

/** Everything the calendar prints while a session is open, in order. */
export function eventsOf(seed: string, date: Day, reports: readonly Report[], storm: number, tight: number): Event[] {
  const on = fixturesOn(date), out = reports.filter((r) => r.inHours && r.date === date).map((r) => resultLine(r, storm));
  if (on.includes('policy')) {
    const f = FIXTURES.policy, draws = stream(`${seed} ${date}`, 'policy'), at = causeAt('rates'), kind = pick(draws, [f.asExpected, f.moves, 1 - f.asExpected - f.moves], (x) => x), up = signOf(draws.next() - 0.5), tone = f.tone * draws.normal(), jump = up * atLeast(draws, f.surprise);
    const expected = kind === 1 ? up * f.points : 0, actual = kind === 0 ? 0 : up * f.points, by = kind === 2 ? jump : tone;
    out.push({ kind: 'policy', tick: HOURS.policy, company: -1, way: kind === 2 ? -up as Way : 0, size: kind === 2 ? 2 : 1, figures: [{ what: 'rate', expected, actual }], cause: { at, by }, moves: pushed({ causes: [[at, by]] }, storm, tight) });
  }
  if (on.includes('budget')) {
    const f = FIXTURES.budget, draws = stream(`${seed} ${date}`, 'budget'), spends = draws.normal(), owes = draws.normal(), market = f.spending * spends + f.deficit * owes, industries = INDUSTRIES.map(() => 0), named: { name: string; way: Way }[] = [];
    for (let n = 0; n < f.industries; n++) {
      const at = draws.below(INDUSTRIES.length), way = signOf(draws.next() - 0.4), by = way * atLeast(draws, f.push);
      if (industries[at] === 0) { industries[at] = by; named.push({ name: INDUSTRIES[at]!, way }); }
    }
    out.push({
      kind: 'budget', tick: HOURS.budget, company: -1, way: Math.abs(market) < 0.4 ? 0 : signOf(market), size: 2, industries: named, moves: pushed({ market, industries }, storm, tight),
      figures: [{ what: 'spending', expected: f.spendingGrowth, actual: tenth(f.spendingGrowth + f.spendingPoints * spends) }, { what: 'deficit', expected: f.deficitAt, actual: tenth(f.deficitAt + f.deficitPoints * owes) }],
    });
  }
  if (on.includes('auto sales')) {
    const f = FIXTURES.sales, draws = stream(`${seed} ${date}`, 'auto sales'), at = causeAt('rural'), sold = draws.normal(), expected = tenth(f.growth + 2 * draws.normal()), makers = INDUSTRIES.map((name) => (name.startsWith('Automobile') ? f.makers * sold : 0));
    out.push({
      kind: 'sales', tick: among(on.includes('budget') ? f.beforeBudget : f.hours, draws.next()), company: -1, way: Math.abs(sold) < 0.3 ? 0 : signOf(sold), size: sizeFor(2 * sold), figures: [{ what: 'sales', expected, actual: tenth(expected + f.points * sold) }], cause: { at, by: f.rural * sold }, moves: pushed({ causes: [[at, f.rural * sold]], industries: makers }, storm, tight),
    });
  }
  return out.sort((a, b) => a.tick - b.tick);
}

