import { DAY_TICKS, openDay, RULESET, TICKERS, type Input } from '../src/index.ts';
import { stream } from '../src/random.ts';

export interface Golden { ruleset: number; days: { seed: string; hash: string }[] }
export const GOLDEN_SEEDS = Array.from({ length: 20 }, (_, i) => `golden-${i + 1}`);

/** One golden day: the crowd, and a visitor who sends about forty orders, cancels and headlines of every kind. */
export function runGolden(seed: string): string {
  const market = openDay({ ruleset: RULESET, seed, wire: 'normal' }), s = stream(seed, 'visitor');
  let sent = 0;
  for (;;) {
    market.step(30 + s.below(120));
    if (market.view.tick >= DAY_TICKS) return market.hash();
    const { id } = TICKERS[s.below(TICKERS.length)]!, { last } = market.view.quote(id), near = last + s.below(61) - 30;
    const order = { type: 'order' as const, ticker: id, side: s.next() < 0.5 ? 'buy' as const : 'sell' as const, qty: 1 + s.below(2000) };
    const kinds: Input[] = [
      { ...order, kind: 'market' }, { ...order, kind: 'limit', px: near }, { ...order, kind: 'stop', stopPx: near },
      { ...order, kind: 'stop-limit', px: near, stopPx: last + s.below(61) - 30 }, { type: 'cancel', orderId: 1 + s.below(sent + 1) },
      { type: 'rumour', ticker: s.next() < 0.1 ? '*' : id, score: s.below(201) - 100, confidence: s.below(101), credibility: s.below(101), novelty: s.below(101) },
    ];
    market.submit(kinds[s.below(kinds.length)]!);
    sent++;
  }
}
