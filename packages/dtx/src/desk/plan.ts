import type { Exits, OrderRequest, Refusal, Side } from '../contract/broker.ts';
import type { Level, Paise } from '../contract/feed.ts';

/** The sums before an order: how large it may be, where it is to be left, what filling it takes, and what to think of first. */
export interface Rules {
  /** The most a trade may lose at its stop. */
  risk: Paise;
  /** Whether a click on a chart or a ladder sends an order at once. Without it, it fills the ticket. */
  click: boolean;
}
export const RULES: Rules = { risk: 2_000_00, click: false }, MOST_RISK: Paise = 10_00_000_00;

export const wayOf = (side: Side): 1 | -1 => (side === 'buy' ? 1 : -1), snap = (px: Paise, tick: Paise): Paise => Math.round(px / tick) * tick;
/** The most shares that lose no more than `risk` when the price goes `apart` the wrong way. */
export const sizeFor = (risk: Paise, apart: Paise, lot = 1): number => (apart > 0 ? Math.floor(risk / apart / lot + 1e-9) * lot : 0);

/** How a stop or a target was given: at a price, or so far from where the trade begins. Points are paise, and percent is in hundredths. */
export type Measure = 'price' | 'points' | 'percent';
export interface Apart { by: Measure; n: number }
/** Where that is, for a stop below or a target above a trade that was bought. */
export function placeOf({ by, n }: Apart, leg: 'stop' | 'target', side: Side, from: Paise, tick: Paise): Paise {
  if (by === 'price') return n;
  const way = wayOf(side) * (leg === 'stop' ? -1 : 1), far = by === 'points' ? n : from * n / 1e4;
  return Math.max(tick, from + way * Math.max(tick, snap(far, tick)));
}
/** The same place, given another way. */
export function measured(by: Measure, at: Paise, from: Paise): Apart { const far = Math.abs(at - from); return { by, n: by === 'price' ? at : by === 'points' ? far : Math.max(1, Math.round(far / from * 1e4)) }; }

/** A stop stands this many average ranges away. The nearer one is for a trade of the day, and the range is of five minutes there and of a day otherwise. */
export const RANGES = 1.5, RANGE_BARS = 14;

/** What the book would do with an order that came now. `short` is what the prices in view do not hold. */
export interface Walk { filled: number; value: Paise; short: number; levels: number }
export function walk(qty: number, against: readonly Level[], side: Side, limit?: Paise): Walk {
  let left = qty, value = 0, levels = 0;
  for (const l of against) {
    if (!left || (limit !== undefined && (l.px - limit) * wayOf(side) > 0)) break;
    const some = Math.min(left, l.qty);
    left -= some; value += some * l.px; levels++;
  }
  return { filled: qty - left, value, short: left, levels };
}
/** What it costs to trade at once, against the middle of the market. */
export const costOf = (w: Walk, side: Side, middle: number): Paise => Math.max(0, Math.round((w.value - w.filled * middle) * wayOf(side)));

/** One thing to think of before sending. `by` names who says it, when that is not the desk. */
export interface Caution { id: string; says: string; /** `stop` means that it would be turned away. */ tone: 'stop' | 'care'; by?: string }
export interface Weighed {
  order: OrderRequest; last: Paise; /** Shares held in the same product, below 0 when short. */ held: number; /** What stands over them already. */ kept?: Exits | undefined;
  /** What it loses at its stop. */ risk?: Paise | undefined; rules: Rules; refusal?: Refusal | undefined; walk?: Walk | undefined; cost?: Paise | undefined; paused?: boolean;
}
interface Words { count(n: number): string; rupees(n: number): string }
/** Of its value, from which a cost is worth saying, and of the price, from which a limit is far. */
const DEAR = 0.0008, FAR = 0.003;
/** A size that was worked out from the rule stays right while the price moves a little. */
const LEEWAY = 1.1;
/** More than this many is a wall that nobody reads. */
const MOST = 3;

/** What to think of before this goes, the weightiest first. */
export function cautions({ order: o, last, held, kept, risk, rules, refusal, walk: w, cost = 0, paused }: Weighed, { count, rupees }: Words): Caution[] {
  const out: Caution[] = [], say = (id: string, says: string, tone: Caution['tone'] = 'care') => { out.push({ id, says, tone }); }, inHand = (n: Paise) => `₹${rupees(n / 100)}`, way = wayOf(o.side), after = held + way * o.qty, opens = after * way > 0;
  if (refusal) say('refused', refusal.says, 'stop');
  if (opens && risk !== undefined && risk > rules.risk * LEEWAY) say('risk', `The stop would lose ${inHand(risk)}, and your rule is ${inHand(rules.risk)}.`);
  if (held && after * held < 0) say('turns', `This closes your ${count(Math.abs(held))} and leaves you ${after > 0 ? 'long' : 'short'} ${count(Math.abs(after))}.`);
  else if (held && !after) say('closes', 'This closes the position.');
  else if (held && Math.abs(after) < Math.abs(held)) say('takes', `This leaves ${count(Math.abs(after))} of your ${count(Math.abs(held))}.`);
  if (opens && risk === undefined && !kept?.stop) say('bare', 'No stop is set, so nothing limits the loss.');
  if (w?.short && o.type !== 'limit' && o.type !== 'stop limit') say('large', w.filled ? `The prices in view hold ${count(w.filled)} of these. The rest pays more.` : 'Nobody stands on the other side now.');
  else if (cost > (w?.value ?? 0) * DEAR) say('dear', `Filling it at once costs about ${inHand(cost)} against the middle price.`);
  if (o.type === 'limit' && o.price !== undefined && (last - o.price) * way > last * FAR) say('far', `Your price is ${inHand(Math.abs(last - o.price))} from the last trade, so it may not fill.`);
  if (held && after * held > 0 && Math.abs(after) > Math.abs(held)) say('adds', `You would hold ${count(Math.abs(after))}. This raises the risk on a trade you are already in.`);
  if (paused) say('paused', 'The market is paused. The order goes when it runs again.');
  return out.slice(0, MOST);
}
