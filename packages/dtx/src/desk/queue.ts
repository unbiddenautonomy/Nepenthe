import type { Order } from '../contract/broker.ts';
import type { Level, Paise, Print } from '../contract/feed.ts';

/**
 * How many shares stand before a limit order that waits. An exchange does not say, so this is worked out as a trader would: all
 * that stood there when it came, less what has traded there since, and never more than stands there now. Orders in front that
 * are pulled cannot be told from orders behind, so the true figure is this one or less.
 */
export class Queues {
  private readonly ahead = new Map<number, { px: Paise; shares: number }>();

  /** `mine` are the live orders of this name, and the book is the one they are in. */
  hear(mine: readonly Order[], bids: readonly Level[], asks: readonly Level[], trades: readonly Print[]): void {
    const own = new Map<Paise, number>(), live = new Set<number>(), rests = mine.filter((o) => (o.state === 'open' || o.state === 'part filled') && o.request.price !== undefined);
    for (const o of rests) own.set(o.request.price!, (own.get(o.request.price!) ?? 0) + (o.request.shows ? Math.min(o.left, o.request.shows) : o.left));
    for (const o of rests) {
      const px = o.request.price!, side = o.request.side === 'buy' ? bids : asks, others = Math.max(0, (side.find((l) => l.px === px)?.qty ?? 0) - own.get(px)!);
      live.add(o.id);
      const was = this.ahead.get(o.id);
      if (!was || was.px !== px) { this.ahead.set(o.id, { px, shares: others }); continue; }
      // Whoever arrives from the other side takes the front of the queue first.
      let gone = 0;
      for (const t of trades) if (t.px === px && t.side !== o.request.side) gone += t.qty;
      was.shares = Math.max(0, Math.min(was.shares - gone, others));
    }
    for (const id of [...this.ahead.keys()]) if (!live.has(id)) this.ahead.delete(id);
  }
  /** Shares in front of an order, or nothing when it does not wait at a price. */
  of(id: number): number | undefined { return this.ahead.get(id)?.shares; }
}
