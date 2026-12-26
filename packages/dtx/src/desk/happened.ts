import type { Account, Order, OrderRequest } from '../contract/broker.ts';
import type { CalendarEvent, Fixture, Phase, Stage, Time } from '../contract/feed.ts';

/** The day in sentences: what has come about, and what is known to be coming. It is read from the clock and the account, and keeps nothing. */
export interface Happening { time: Time; text: string; /** The visitor's own doing. */ mine?: true }
/** How names and numbers are written, which the screens decide. */
export interface Words { named(id: string): string; count(n: number): string; rupees(n: number): string }

const STAGES: Record<Exclude<Phase, 'halt'>, [came: string, comes: string]> = {
  'pre-open': ['The pre-open auction began.', 'The pre-open auction begins'], 'trading': ['Trading opened.', 'Trading opens'],
  'closing': ['Trading ended, and the closing auction began.', 'Trading ends, and the closing auction begins'], 'after': ['The closing auction set the day’s last prices.', 'The closing auction sets the day’s last prices'],
};
const FIXTURES: Record<Fixture, string> = { 'weekly expiry': 'Weekly contracts expire today', 'monthly expiry': 'Monthly contracts expire today', 'policy': 'The central bank says its rate today', 'budget': 'The budget is read today', 'rebalance': 'The indices change their members today', 'auto sales': 'Carmakers tell last month’s sales today', 'results season': 'Companies are telling their results' };

const terms = (r: OrderRequest, w: Words): string => (r.type === 'market' ? 'at market' : r.type === 'limit' ? `at ${w.rupees(r.price! / 100)}` : `once it trades at ${w.rupees(r.trigger! / 100)}`);
function told(o: Order, w: Words): string {
  const { request: r } = o, buy = r.side === 'buy', name = w.named(r.instrument), what = `your order to ${r.side} ${w.count(r.qty)} ${name}`, got = `${buy ? 'Bought' : 'Sold'} ${w.count(o.filled)}`, at = w.rupees(o.average / 100);
  if (o.squareOff && o.filled) return `Intraday trading ended, and the broker ${buy ? 'bought back' : 'sold'} your ${w.count(o.filled)} ${name} at ${at}.`;
  switch (o.state) {
    case 'filled': return `${got} ${name} at ${at}.`;
    case 'part filled': return `${got} of ${w.count(r.qty)} ${name} at ${at}, and the rest is waiting.`;
    case 'refused': return `The exchange turned ${what} away. ${o.why?.says ?? ''}`.trim();
    case 'cancelled': return `${o.filled ? `${got} ${name} at ${at}, and the rest of the order ended.` : `${what[0]!.toUpperCase()}${what.slice(1)} ended.`} ${o.why?.says ?? ''}`.trim();
    default: return `${what[0]!.toUpperCase()}${what.slice(1)} ${terms(r, w)} is waiting.`;
  }
}

/** Everything up to now, the oldest first. */
export function happened(now: Time, day: readonly Stage[], { orders, fills }: Pick<Account, 'orders' | 'fills'>, w: Words): Happening[] {
  const last = new Map(fills.map((f) => [f.order, f.time]));
  return [...day.filter((s) => s.from <= now).map((s) => ({ time: s.from, text: STAGES[s.phase][0] })), ...orders.map((o) => ({ time: last.get(o.id) ?? o.time, text: told(o, w), mine: true as const }))].sort((a, b) => a.time - b.time);
}
/** What the day is known to bring, the nearest first. */
export function coming(now: Time, day: readonly Stage[], squareOff: Time): Happening[] {
  return [...day.map((s) => ({ time: s.from, text: STAGES[s.phase][1] })), { time: squareOff, text: 'The broker closes what is left of intraday positions' }].filter((h) => h.time > now).sort((a, b) => a.time - b.time);
}
/** What today is, when it is not a day like any other. */
export const today = (date: string, calendar: readonly CalendarEvent[]): string[] => calendar.filter((e) => e.date === date).map((e) => FIXTURES[e.what]);
