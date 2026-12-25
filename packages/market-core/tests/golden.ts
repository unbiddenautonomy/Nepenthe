import { DAY_TICKS, openDay, RULESET, type DaySettings, type Input } from '../src/index.ts';
import { stream } from '../src/random.ts';
import { tradingDay } from '../src/calendar.ts';

export interface Golden { ruleset: number; days: { seed: string; date: string; hash: string }[] }
/** Twenty worlds, on twenty sessions in a row. */
export const GOLDEN_DAYS: { seed: string; date: string }[] = [];
for (let date = '2026-12-24', i = 1; i <= 20; i++, date = tradingDay(date, 1)) GOLDEN_DAYS.push({ seed: `golden-${i}`, date });

/** One golden day: all fifty companies, and a visitor who sends about two hundred orders, changes, cancels and headlines of every kind. */
export function runGolden(i: number): string {
  const { seed, date } = GOLDEN_DAYS[i]!, day: DaySettings = { ruleset: RULESET, seed, date, wire: 'normal' };
  const market = openDay(day), { instruments } = market.view, s = stream(seed, 'visitor');
  let sent = 0;
  for (;;) {
    market.step(20 + s.below(200));
    if (market.view.tick >= DAY_TICKS) return market.hash();
    const { id, tick } = instruments[s.below(instruments.length)]!, { last } = market.view.quote(id), near = () => Math.round(last / tick + s.below(61) - 30) * tick;
    const qty = 1 + s.below(2000), order = { type: 'order' as const, ticker: id, side: s.next() < 0.5 ? 'buy' as const : 'sell' as const, qty }, mine = 1 + s.below(sent + 1);
    const kinds: Input[] = [
      { ...order, kind: 'market' }, { ...order, kind: 'limit', px: near() }, { ...order, kind: 'limit', px: near(), now: true }, { ...order, kind: 'limit', px: near(), shows: Math.ceil(qty / 10) },
      { ...order, kind: 'stop', stopPx: near() }, { ...order, kind: 'stop-limit', px: near(), stopPx: near() }, { type: 'cancel', orderId: mine }, { type: 'change', orderId: mine, qty },
      { type: 'rumour', ticker: s.next() < 0.1 ? '*' : id, score: s.below(201) - 100, confidence: s.below(101), credibility: s.below(101), novelty: s.below(101) },
    ];
    sent = market.submit(kinds[s.below(kinds.length)]!);
  }
}
