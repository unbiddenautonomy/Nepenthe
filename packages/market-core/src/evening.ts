import type { Day } from './calendar.ts';
import type { CrowdSettings } from './crowd/settings.ts';
import { EVERYWHERE, ownerOf, WILD, type Ledger } from './ledger.ts';
import type { Listed } from './listing.ts';
import type { Block, Evening } from './public.ts';
import type { TradeTape } from './trades.ts';
import { INSTITUTIONS, type HouseKind } from './world/settings.ts';

/** Who counts as an institution from abroad, and who as one at home. The quick funds and the trading desks are neither, as on the real lists. */
const SIDES = { foreign: ['foreign fund'], domestic: ['domestic fund', 'insurer', 'index fund'] } as const satisfies Record<string, readonly HouseKind[]>;
const sideOf = (owner: number): keyof typeof SIDES | undefined => { const kind = INSTITUTIONS[owner - ownerOf(0)]?.kind; return kind && (Object.keys(SIDES) as (keyof typeof SIDES)[]).find((s) => (SIDES[s] as readonly HouseKind[]).includes(kind)); };
/** The buyer of a block, whose order is the same size as its seller's. */
const TAKES = WILD + 1;

/**
 * What an exchange publishes in the evening, from who traded with whom. Whoever trades all day takes home what is left at the end. A
 * regular trader is a stream of small investors, who seldom are the same person twice, so all that one buys goes home with somebody.
 */
export function eveningOf(date: Day, listed: readonly Listed[], tapes: readonly TradeTape[], ledger: Ledger, crowd: CrowdSettings | null): Evening {
  const flows = { foreign: { bought: 0, sold: 0 }, domestic: { bought: 0, sold: 0 } }, sides = Array.from({ length: EVERYWHERE }, (_, owner) => sideOf(owner)), blocks: Block[] = [];
  const delivered = listed.map(({ id }, i) => {
    const tape = tapes[i]!, block = { qty: 0, value: 0 }, regulars = EVERYWHERE + (crowd?.makers.count ?? 0), others = regulars + (crowd?.noise.count ?? 0), first = ledger.firstOf(i) - EVERYWHERE;
    let volume = 0, taken = ledger.holdings(i).reduce((sum, qty, at) => sum + (at >= regulars && at < others ? 0 : Math.max(0, qty)), 0);
    for (let n = 0; n < tape.length; n++) {
      const { px, qty, buyer, seller } = tape.at(n), buys = buyer < EVERYWHERE && sides[buyer], sells = seller < EVERYWHERE && sides[seller];
      volume += qty;
      if (buys) flows[buys].bought += px * qty;
      if (sells) flows[sells].sold += px * qty;
      if (buyer - first >= regulars && buyer - first < others) taken += qty;
      if (buyer === TAKES) { block.qty += qty; block.value += px * qty; }
    }
    if (block.qty) blocks.push({ ticker: id, qty: block.qty, px: Math.round(block.value / block.qty) });
    return { ticker: id, share: volume ? taken / volume : 0 };
  });
  return { date, flows, blocks, delivered };
}
