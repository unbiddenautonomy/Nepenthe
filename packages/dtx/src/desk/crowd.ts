/**
 * Six readings that say how the whole market is behaving, in the same form as a name's own. The feed counts the crowd, and this says
 * what the counts mean and where they stand among the same minute of earlier days. None of it needs a model.
 */
import type { Crowd, CrowdMark, Instrument, Paise } from '../contract/feed.ts';
import { FEW, placeOf, rankAmong, type Sign, type Vitals } from './vitals.ts';

const DAY = 86_400, MINUTE = 60;
export const MARKET_SIGNS = ['Breadth', 'Dispersion', 'Togetherness', 'Volatility', 'Liquidity', 'Flow'] as const;
/** A reading above this share of earlier days is high, and one below the other is low. */
const HIGH = 0.7, LOW = 0.3;
/** The share of companies that has to be up, or down, before the market as a whole leans. */
const MOST = 0.6;
/** Average correlations at which one trade drives the market, and at which there is none. */
const ONE = 0.45, NONE = 0.12;
/** Spreads and waiting orders against usual at which trading costs more, or less. */
const THIN = 0.8, DEEP = 1.25;
/** How much more of the index has to lean one way before it is said. */
const LEANS = 0.15;
/** Sessions that the gauge's own year has, that the index's real moves are counted over, and in a year. */
const YEAR = 250, MONTH = 20, SESSIONS = 252;

/** The gauge of expected moves: where it stands, where it closed in each earlier session, and what the index really did. */
export interface Gauge { name: string; index: string; now: Paise; closes: readonly Paise[]; indexCloses: readonly Paise[] }

/** How far a price really moves in a year at the pace of its last sessions, in percent. */
export function movedAt(closes: readonly Paise[]): number | undefined {
  const last = closes.slice(-MONTH - 1), moves = last.slice(1).map((px, i) => Math.log(px / last[i]!));
  return moves.length < MONTH ? undefined : Math.sqrt(moves.reduce((a, m) => a + m * m, 0) / moves.length * SESSIONS) * 100;
}

/** The six signs, or nothing before the first whole minute. */
export function readMarket(crowd: Crowd, gauge: Gauge | undefined): Vitals | undefined {
  const now = crowd.minutes.at(-1), { many, books, leans, before } = crowd;
  if (!now) return undefined;
  const by = crowd.times.at(-1)! % DAY + MINUTE, whole = (n: number) => `${Math.round(n * 100)}%`;
  const among = (x: number | undefined, of: (m: CrowdMark) => number | undefined) => rankAmong(x ?? NaN, before.flatMap((m) => of(m) ?? []));
  /** What a rank is worth in words, when there is one. */
  const against = (rank: number | undefined, high: string, low: string): string => (rank === undefined ? '' : rank >= HIGH ? `, ${high}` : rank <= LOW ? `, ${low}` : ', about usual');

  const breadth = now.up / many >= MOST ? 1 : now.down / many >= MOST ? -1 : 0, flat = many - now.up - now.down;
  const apart = now.apart.toFixed(1), spread = among(now.apart, (m) => m.apart), alike = among(now.together, (m) => m.together);
  const one = now.together === undefined ? undefined : now.together >= ONE ? 'Moving as one' : now.together <= NONE ? 'Each its own way' : 'Partly together';
  const ease = books && books.depth / books.spread, liquid = among(ease, (m) => (m.spread && m.depth !== undefined ? m.depth / m.spread : undefined)), easy = ease === undefined ? undefined : ease >= DEEP ? 'Deep' : ease <= THIN ? 'Thin' : 'Usual';
  const net = leans.buying - leans.selling, way = net > LEANS ? 1 : net < -LEANS ? -1 : 0;
  return { by, signs: [
    { name: 'Breadth', more: 'More of them are up', ...among(now.up, (m) => m.up), way: breadth, brief: `${now.up} of ${many} up`, says: `${now.up} up and ${now.down} down`, why: `${flat ? `${flat} ${flat === 1 ? 'stands' : 'stand'} where ${flat === 1 ? 'it' : 'they'} closed. ` : ''}${now.above} of ${many} stand above the average price paid for them today.` },
    { name: 'Dispersion', more: 'Further apart', ...spread, way: 0, brief: `${apart}% apart`, says: `${apart}% apart${against(spread.rank, 'wider than usual', 'closer than usual')}`, why: 'That is how far one company’s change today usually is from the average change. When it is high, picking the right name matters more than being right about the market.' },
    { name: 'Togetherness', more: 'More alike', ...alike, way: 0, ...(one === undefined ? { brief: 'Too early', says: 'Too early to say', why: 'It looks at the last half hour, and the day has not had one yet.' } : { brief: one, says: one, why: `Any two of them moved ${now.together!.toFixed(2)} alike over the last half hour, where 1 is one trade driving everything and 0 is none.` }) },
    volatility(gauge),
    { name: 'Liquidity', more: 'Easier to trade', ...liquid, way: 0, ...(easy === undefined ? { brief: 'Not known', says: 'Not known', why: 'It takes the earlier days as they traded to know what is usual, and they are not here.' } : { brief: easy, says: { Deep: 'Deeper than usual', Thin: 'Thinner than usual', Usual: 'About usual' }[easy]!, why: `For this hour, the middle company’s best prices are ${books!.spread.toFixed(1)} times as far apart as usual, and ${books!.depth.toFixed(1)} times the usual shares wait near them.` }) },
    { name: 'Flow', more: 'More buying', cases: 0, ranked: 'Not ranked. The days before do not say who arrived for each trade.', way, brief: way ? (way > 0 ? 'Buying' : 'Selling') : 'Even', says: `${whole(leans.buying)} leans to buying, ${whole(leans.selling)} to selling`, why: 'Each company counts for its share of the index. It leans by the orders that wait nearest its price, and by who arrived over the last five minutes.' },
  ] };
}

/** The gauge against its own year, and against what the index has really done. */
function volatility(gauge: Gauge | undefined): Sign {
  const same = { name: 'Volatility', more: 'Higher', way: 0 as const };
  if (!gauge?.now) return { ...same, cases: 0, brief: '…', says: 'Reading the year behind it', why: '' };
  const { name, index, now, closes, indexCloses } = gauge, { rank, cases } = rankAmong(now, closes.slice(-YEAR)), stands = (now / 100).toFixed(2), moved = movedAt(indexCloses);
  const says = `${stands}${rank === undefined ? '' : rank >= HIGH ? ', high for its year' : rank <= LOW ? ', low for its year' : ', in the middle of its year'}`;
  return {
    ...same, cases, ...(rank === undefined ? {} : { rank }), brief: rank === undefined ? stands : rank >= HIGH ? `High, ${stands}` : rank <= LOW ? `Low, ${stands}` : stands, says,
    ranked: rank === undefined ? `Not ranked. Only ${cases} earlier closes are known, and it takes ${FEW}.` : `${placeOf(same.more, rank, cases)}.`,
    why: `${name} is how far ${index} is expected to move in a year, in percent.${moved === undefined ? '' : ` At the pace of its last ${MONTH} sessions it really moves ${moved.toFixed(1)}%.`}`,
  };
}

/** What one member did to an index today, in points of it. */
export interface Pull { id: string; points: number }
/** Every member of an index by what it did to it, the one that lifted it most in front. They add up to what the index moved. */
export function pullsOn(index: Instrument, last: (id: string) => Paise | undefined, before: (id: string) => Paise): Pull[] {
  return (index.members ?? []).map(({ id, part }): Pull => ({ id, points: index.previousClose / 100 * part * ((last(id) ?? before(id)) / before(id) - 1) })).sort((a, b) => b.points - a.points);
}
/** The few that did most each way, and what all the others did together. */
export function mostOf(all: readonly Pull[], each: number): { lifts: Pull[]; drags: Pull[]; rest: { many: number; points: number } } {
  if (all.length <= 2 * each) return { lifts: all.filter((p) => p.points > 0), drags: all.filter((p) => p.points <= 0), rest: { many: 0, points: 0 } };
  const lifts = all.slice(0, each).filter((p) => p.points > 0), drags = all.slice(-each).filter((p) => p.points < 0), rest = all.slice(lifts.length, all.length - drags.length);
  return { lifts, drags, rest: { many: rest.length, points: rest.reduce((a, p) => a + p.points, 0) } };
}
