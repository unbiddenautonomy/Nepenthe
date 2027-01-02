import type { Level, Print, Time } from '../contract/feed.ts';

/**
 * Who is pushing a price, read from three places that deserve different trust. Waiting is what rests in the book, which can be
 * taken back. Changing is what is being added and taken back. Done is what traded, and who crossed the spread to do it. Each runs
 * from -1, all sellers, to 1, all buyers, over the last ten seconds of the market and over the last minute.
 */
export type Lean = readonly [now: number, minute: number];
export interface Pressure { waiting: Lean; changing: Lean; done: Lean; /** Whether the minute has enough in it to be worth reading. */ enough: boolean }
export const NOW = 10, MINUTE = 60;
/** Below this either way, a reading is even. */
export const EVEN = 0.08;
export const wayOf = (n: number): -1 | 0 | 1 => (n > EVEN ? 1 : n < -EVEN ? -1 : 0);

interface Moment { time: Time; /** Seconds it stands for. */ span: number; waiting: number; added: number; changed: number }
const share = (part: number, whole: number) => (whole ? Math.max(-1, Math.min(1, part / whole)) : 0);

/** The near levels count for more, because an order far away may never trade. */
export function leanOf(bids: readonly Level[], asks: readonly Level[]): number {
  const weigh = (side: readonly Level[]) => side.reduce((a, l, i) => a + l.qty / (i + 1), 0), b = weigh(bids), a = weigh(asks);
  return share(b - a, a + b);
}
/**
 * What was added to one side less what was taken back, and both together. Shares that traded left the book without anyone taking
 * them back, so they are put back first. Only prices that both books reach are compared, because a level that came into view was
 * there before.
 */
function change(before: readonly Level[], after: readonly Level[], way: 1 | -1, traded: ReadonlyMap<number, number>): [net: number, gross: number] {
  if (!before.length || !after.length) return [0, 0];
  const edge = way > 0 ? Math.max(before.at(-1)!.px, after.at(-1)!.px) : Math.min(before.at(-1)!.px, after.at(-1)!.px), inside = (px: number) => (px - edge) * way >= 0, was = new Map(before.map((l) => [l.px, l.qty]));
  let net = 0, gross = 0;
  const count = (by: number) => { net += by; gross += Math.abs(by); };
  for (const { px, qty } of after) if (inside(px)) { count(qty - (was.get(px) ?? 0) + (traded.get(px) ?? 0)); was.delete(px); }
  for (const [px, qty] of was) if (inside(px)) count((traded.get(px) ?? 0) - qty);
  return [net, gross];
}

/** Follows one book. It is told each new book with the trades since the last. */
export class PressureGauge {
  private readonly past: Moment[] = [];
  private readonly prints: Print[] = [];
  private book: { bids: readonly Level[]; asks: readonly Level[] } | undefined;
  private at: Time = 0;

  hear(time: Time, bids: readonly Level[], asks: readonly Level[], trades: readonly Print[]): void {
    const hit = new Map<number, number>(), lifted = new Map<number, number>();
    for (const p of trades) {
      const { px, qty, side } = p;
      // An auction matches everyone at once, so nobody in it reached for the other side.
      if (side === 'cross') continue;
      this.prints.push(p);
      const taken = side === 'buy' ? lifted : hit;
      taken.set(px, (taken.get(px) ?? 0) + qty);
    }
    const [b, onB] = change(this.book?.bids ?? [], bids, 1, hit), [a, onA] = change(this.book?.asks ?? [], asks, -1, lifted);
    this.past.push({ time, span: this.book ? Math.max(0, time - this.at) : 1, waiting: leanOf(bids, asks), added: b - a, changed: onB + onA });
    for (const kept of [this.past, this.prints]) { const old = kept.findIndex((m) => m.time > time - MINUTE); kept.splice(0, old < 0 ? kept.length : old); }
    this.book = { bids, asks };
    this.at = time;
  }

  read(): Pressure {
    const over = (seconds: number) => {
      const now = this.past.filter((m) => m.time > this.at - seconds), sum = (of: (m: Moment) => number) => now.reduce((a, m) => a + of(m), 0), spans = sum((m) => m.span);
      let bought = 0, traded = 0;
      for (const { time, qty, side } of this.prints) if (time > this.at - seconds) { traded += qty; bought += side === 'buy' ? qty : -qty; }
      return [spans ? sum((m) => m.waiting * m.span) / spans : now.at(-1)?.waiting ?? 0, share(sum((m) => m.added), sum((m) => m.changed)), share(bought, traded)] as const;
    };
    const a = over(NOW), b = over(MINUTE);
    return { waiting: [a[0], b[0]], changing: [a[1], b[1]], done: [a[2], b[2]], enough: this.prints.length > 0 };
  }
}

/** The three put in words. A disagreement is named, because it is the event worth knowing. */
export function caseOf(p: Pressure, horizon: 0 | 1 = 0): string {
  if (!p.enough) return 'Waiting for trades to read.';
  const [w, c, d] = [wayOf(p.waiting[horizon]), wayOf(p.changing[horizon]), wayOf(p.done[horizon])];
  if (w && w === c && c === d) return w > 0 ? 'All three lean up. Buyers are waiting, adding and paying.' : 'All three lean down. Sellers are waiting, adding and hitting bids.';
  if (w > 0 && d < 0) return 'The book leans up while trades hit the bid. A wall being absorbed, or a bluff.';
  if (w < 0 && d > 0) return 'Sellers are stacked, and buyers keep paying through them.';
  if (!d) return w || c ? `Orders lean ${(w || c) > 0 ? 'up' : 'down'}, and trades are even. Nobody is paying up for that view yet.` : 'Even on all three. Nobody is pushing.';
  return `Trades lean ${d > 0 ? 'up' : 'down'}, and the book has not followed.`;
}
