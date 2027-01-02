import type { CrowdSettings } from './settings.ts';
import type { Desk } from './desk.ts';
import type { Makers } from './makers.ts';

/** One company as this sees it: who makes its market, the industry it is in, and its weight in the main index. */
export interface Followed { readonly desk: Desk; readonly makers: Makers; readonly industry: number; readonly weight: number }
interface Follower { readonly of: number; readonly by: number; /** What its makers have still to follow, in its usual days. */ owed: number }

/**
 * The largest company of an industry is looked at by everybody, so it moves first. Makers in the others watch it and bring their own prices after it over the
 * next few seconds. They follow a part of it, because some of what it does is only its own.
 */
export class Followers {
  private readonly all: readonly Followed[];
  private readonly follows: Follower[];
  /** Where each leader stood a second ago, by its place in the list. */
  private readonly stood = new Map<number, number>();
  private readonly s: CrowdSettings['followers'];

  constructor(settings: CrowdSettings, all: readonly Followed[]) {
    this.all = all;
    this.s = settings.followers;
    this.follows = all.flatMap(({ industry, weight }, of) => {
      const by = all.findIndex((o) => o.industry === industry && all.every((x) => x.industry !== industry || x.weight <= o.weight));
      return by === of || all[by]!.weight === weight ? [] : [{ of, by, owed: 0 }];
    });
  }

  /** Trading starts, and nobody owes anything for the night. */
  open(): void { this.stood.clear(); for (const f of this.follows) f.owed = 0; }

  act(): void {
    const { share, lasts } = this.s, moved = new Map<number, number>();
    for (const { by } of this.follows) if (!moved.has(by)) {
      const { desk } = this.all[by]!, now = desk.middle(), was = this.stood.get(by) ?? now;
      moved.set(by, (now - was) / (desk.close * desk.dayMove));
      this.stood.set(by, now);
    }
    for (const f of this.follows) {
      const { desk, makers } = this.all[f.of]!, pays = (f.owed += share * moved.get(f.by)!) / lasts;
      f.owed -= pays;
      makers.follow(pays * desk.close * desk.dayMove);
    }
  }
}
