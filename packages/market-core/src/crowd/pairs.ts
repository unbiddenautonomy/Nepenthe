import type { Order } from '../book.ts';
import { COMPANIES, HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import { LOADS, INDUSTRIES } from '../world/loads.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** Companies of one industry next to each other in size, as their places among the fifty. Each pair has a trader of its own. */
export const PAIRS: readonly (readonly [number, number])[] = INDUSTRIES.flatMap((_, industry) => {
  const own = COMPANIES.map((c, i) => ({ i, weight: c.weight })).filter(({ i }) => LOADS[i]!.industry === industry).sort((a, b) => b.weight - a.weight || a.i - b.i);
  return Array.from({ length: own.length >> 1 }, (_, n) => [own[2 * n]!.i, own[2 * n + 1]!.i] as const);
});

interface Pair { readonly owner: number; readonly a: Desk; readonly b: Desk; /** What each has usually cost lately. */ slowA: number; slowB: number; /** Steps bought of the first and sold of the second, or the other way below 0. */ steps: number }

/** Pairs traders watch two companies of one industry. When one runs away from the other they sell it and buy the one left behind, which is what ties the books of a sector together. */
export class Pairs {
  private readonly pairs: Pair[];
  private readonly s: CrowdSettings['pairs'];

  /** `deskOf` gives a company's desk by its place among the fifty, when it is listed. */
  constructor(settings: CrowdSettings, deskOf: (company: number) => Desk | undefined, first: number) {
    this.s = settings.pairs;
    this.pairs = PAIRS.flatMap(([x, y], n) => { const a = deskOf(x), b = deskOf(y); return a && b ? [{ owner: first + n, a, b, slowA: 0, slowB: 0, steps: 0 }] : []; });
  }

  open(): void { for (const p of this.pairs) if (p.slowA === 0) { p.slowA = p.a.middle(); p.slowB = p.b.middle(); } }

  act(tick: Tick): void {
    const { s } = this;
    for (let n = 0; n < this.pairs.length; n++) {
      if ((tick + n) % s.every !== 0) continue;
      const p = this.pairs[n]!, a = p.a.middle(), b = p.b.middle(), apart = (a / p.slowA - 1) / p.a.dayMove - (b / p.slowB - 1) / p.b.dayMove;
      p.slowA += (a - p.slowA) * s.every / s.memory;
      p.slowB += (b - p.slowB) * s.every / s.memory;
      const want = tick > HOURS.closes - s.leaves ? 0 : Math.abs(apart) < s.apart * Math.abs(p.steps) - s.apart / 2 || apart * p.steps > 0 ? p.steps - Math.sign(p.steps) : Math.abs(apart) > s.apart * (Math.abs(p.steps) + 1) && Math.abs(p.steps) < s.steps ? p.steps - Math.sign(apart) : p.steps;
      if (want === p.steps) continue;
      const way: Way = want > p.steps ? 1 : -1;
      this.move(p.a, p.owner, way, want);
      this.move(p.b, p.owner, way === 1 ? -1 : 1, -want);
      p.steps = want;
    }
  }

  /** Trades until it holds so many steps of a company. */
  private move(desk: Desk, owner: number, way: Way, steps: number): Order | undefined {
    const qty = (desk.shares(this.s.size) * steps - desk.holding(owner)) * way;
    return qty > 0 ? desk.market(owner, way, qty) : undefined;
  }
}
