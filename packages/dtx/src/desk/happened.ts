import type { Account, Order, OrderRequest } from '../contract/broker.ts';
import type { CalendarEvent, Cause, Due, Fixture, Headline, Phase, Stage, Time } from '../contract/feed.ts';
import type { Ring } from './alerts.ts';

/**
 * The day in sentences: what has come about, and what is known to be coming. It is read from the clock, the account, the wire and
 * what the director slowed for. `key` changes when there is something new to say of the same thing.
 */
export interface Happening { key: string; time: Time; text: string; of: 'session' | 'trade' | 'news' | 'watch' | 'alert'; /** The visitor's own doing. */ mine?: true; /** The name it is about. */ id?: string }
/** How names and numbers are written, which the screens decide. */
export interface Words { named(id: string): string; count(n: number): string; rupees(n: number): string }
export interface Told { day: readonly Stage[]; account: Pick<Account, 'orders' | 'fills'>; /** Only the lines that are worth telling this visitor. */ news?: readonly Headline[]; causes?: readonly Cause[]; /** Prices the visitor drew a line at, as a name and a price. */ lines?: ReadonlySet<string>; /** Alerts that have rung, and the prices of those that wait, which speak for themselves. */ rings?: readonly Ring[]; awaited?: ReadonlySet<string> }

const STAGES: Record<Exclude<Phase, 'halt'>, [came: string, comes: string, mark: string]> = {
  'pre-open': ['The pre-open auction began.', 'The pre-open auction begins', 'Pre-open'], 'trading': ['Trading opened.', 'Trading opens', 'Open'],
  'closing': ['Trading ended, and the closing auction began.', 'Trading ends, and the closing auction begins', 'Closing auction'], 'after': ['The closing auction set the day’s last prices.', 'The closing auction sets the day’s last prices', 'Close'],
};
const FIXTURES: Record<Fixture, string> = { 'weekly expiry': 'Weekly contracts expire today', 'monthly expiry': 'Monthly contracts expire today', 'policy': 'The central bank says its rate today', 'budget': 'The budget is read today', 'rebalance': 'The indices change their members today', 'auto sales': 'Carmakers tell last month’s sales today', 'results season': 'Companies are telling their results' };

const terms = (r: OrderRequest, w: Words): string => (r.type === 'market' ? 'at market' : r.type === 'limit' ? `at ${w.rupees(r.price! / 100)}` : `once it trades at ${w.rupees(r.trigger! / 100)}`);
const upper = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
/** What to say of an order, or nothing while a stop or a target only stands and waits. */
function told(o: Order, w: Words): string | undefined {
  const { request: r } = o, buy = r.side === 'buy', name = w.named(r.instrument), what = `your order to ${r.side} ${w.count(r.qty)} ${name}`, got = `${buy ? 'Bought' : 'Sold'} ${w.count(o.filled)}`, at = w.rupees(o.average / 100);
  if (o.squareOff && o.filled) return `Intraday trading ended, and the broker ${buy ? 'bought back' : 'sold'} your ${w.count(o.filled)} ${name} at ${at}.`;
  if (o.exit) return o.filled ? `Your ${o.exit} was reached, and ${buy ? 'bought back' : 'sold'} ${w.count(o.filled)} ${name} at ${at}.` : o.state === 'refused' || (o.state === 'cancelled' && o.why) ? `The exchange took your ${o.exit} on ${name} away. ${o.why?.says ?? ''}`.trim() : undefined;
  // What a fill puts at risk is said with it, while its stop is still as it was sent.
  const stop = r.exits?.stop, risk = stop && o.filled ? (o.average - stop) * (buy ? 1 : -1) * o.filled : 0, safe = risk > 0 ? ` The stop at ${w.rupees(stop! / 100)} puts ₹${w.count(Math.round(risk / 100))} at risk.` : '';
  switch (o.state) {
    case 'filled': return `${got} ${name} at ${at}.${safe}`;
    case 'part filled': return `${got} of ${w.count(r.qty)} ${name} at ${at}, and the rest is waiting.`;
    case 'refused': return `The exchange turned ${what} away. ${o.why?.says ?? ''}`.trim();
    case 'cancelled': return `${o.filled ? `${got} ${name} at ${at}, and the rest of the order ended.` : `${upper(what)} ${o.why ? 'ended' : 'was cancelled'}.`} ${o.why?.says ?? ''}`.trim();
    default: return `${upper(what)} ${terms(r, w)} is waiting.`;
  }
}
/** Only these causes need a sentence. The others are told by the order, the headline or the hour that made them. */
function slowed(c: Cause, w: Words, lines: ReadonlySet<string>, awaited: ReadonlySet<string>): string | undefined {
  if (c.of === 'halt') return 'The exchange halted trading.';
  if (!c.id || c.px === undefined || (c.of === 'level' && awaited.has(`${c.id} ${c.px}`))) return undefined;
  const at = w.rupees(c.px / 100), up = c.way === 'up';
  if (c.of === 'order') return `${w.named(c.id)} is close to your price, ${at}.`;
  return c.of === 'level' ? `${w.named(c.id)} went ${up ? 'above' : 'below'} ${lines.has(`${c.id} ${c.px}`) ? 'your line at' : up ? 'yesterday’s high,' : 'yesterday’s low,'} ${at}.` : undefined;
}
/** A line of the wire with its names written out. */
export const written = (h: Pick<Headline, 'text'>, w: Pick<Words, 'named'>): string => h.text.replaceAll(/\{([^}]+)\}/g, (_, id: string) => w.named(id));

/** Everything up to now, the oldest first. */
export function happened(now: Time, { day, account: { orders, fills }, news = [], causes = [], lines = new Set(), rings = [], awaited = new Set() }: Told, w: Words): Happening[] {
  const last = new Map(fills.map((f) => [f.order, f.time])), rung = new Set(rings.map((r) => r.line));
  return [
    ...day.filter((s) => s.from <= now).map((s): Happening => ({ key: `stage ${s.phase}`, time: s.from, text: STAGES[s.phase][0], of: 'session' })),
    ...orders.flatMap((o): Happening[] => { const text = told(o, w); return text ? [{ key: `order ${o.id} ${o.state === 'sent' || o.state === 'waiting' || o.state === 'held' ? 'open' : o.state}`, time: last.get(o.id) ?? o.time, text, of: 'trade', mine: true, id: o.request.instrument }] : []; }),
    // A line that rang an alert is told by the alert.
    ...news.filter((h) => !rung.has(h.id)).map((h): Happening => ({ key: `line ${h.id}`, time: h.time, text: written(h, w), of: 'news', ...(h.instrument ? { id: h.instrument } : {}) })),
    ...causes.flatMap((c): Happening[] => { const text = slowed(c, w, lines, awaited); return text ? [{ key: `cause ${c.of} ${c.time} ${c.id ?? ''}`, time: c.time, text, of: 'watch', ...(c.id ? { id: c.id } : {}) }] : []; }),
    ...rings.map((r): Happening => ({ key: `alert ${r.key} ${r.time}`, time: r.time, text: written(r, w), of: 'alert', mine: true, ...(r.id ? { id: r.id } : {}) })),
  ].sort((a, b) => a.time - b.time);
}

export interface Coming { time: Time; text: string; /** In a word or two, for a mark on the timeline. */ mark: string; stage?: true; id?: string }
const known = (d: Due, w: Pick<Words, 'named'>): Omit<Coming, 'time'> => {
  const { what, instrument } = d, id = instrument ? { id: instrument } : {};
  return what === 'policy' ? { text: 'The central bank says its rate', mark: 'Rate decision' } : what === 'budget' ? { text: 'The budget is read', mark: 'Budget' } : what === 'settlement' ? { text: 'The half hour that settles today’s contracts begins', mark: 'Settlement' } : { text: `${instrument ? w.named(instrument) : 'A company'} tells its results`, mark: `${instrument ? `${w.named(instrument)} results` : 'Results'}`, ...id };
};
/** What the day is known to bring, the nearest first. */
export function coming(now: Time, day: readonly Stage[], squareOff: Time, due: readonly Due[] = [], w: Pick<Words, 'named'> = { named: (id) => id }): Coming[] {
  return [
    ...day.map((s): Coming => ({ time: s.from, text: STAGES[s.phase][1], mark: STAGES[s.phase][2], stage: true })), { time: squareOff, text: 'The broker closes what is left of intraday positions', mark: 'Intraday ends' }, ...due.map((d): Coming => ({ time: d.time, ...known(d, w) })),
  ].filter((h) => h.time > now).sort((a, b) => a.time - b.time);
}
/** What today is, when it is not a day like any other. */
export const today = (date: string, calendar: readonly CalendarEvent[]): string[] => calendar.filter((e) => e.date === date).map((e) => FIXTURES[e.what]);
