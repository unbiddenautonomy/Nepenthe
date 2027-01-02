import { stream, type Stream } from '../random.ts';
import { PANIC_LASTS, SEASONS, SHOCK, type Regime } from './settings.ts';

/** A stretch of one weather. */
export interface Spell {
  readonly regime: Regime;
  /** Sessions it lasts. The last of a season runs to the end of it. */
  readonly lasts: number;
  /** The cause that set it off, by its place in `SHOCK.causes`. */
  readonly shock?: number;
}

/** The place of a draw among shares that come to 1. */
export function pick<T>(draws: Stream, options: readonly T[], share: (of: T) => number): number {
  let u = draws.next();
  for (let i = 0; i < options.length - 1; i++) { u -= share(options[i]!); if (u < 0) return i; }
  return options.length - 1;
}

/** The weather of one season of a world. */
export function seasonOf(seed: string, quarter: string): Spell[] {
  const draws = stream(`${seed} ${quarter}`, 'season'), { spells, shock, panic } = SEASONS[pick(draws, SEASONS, (s) => s.share)]!, out: Spell[] = [];
  const between = (low: number, high: number) => low + draws.below(high - low + 1), cause = pick(draws, SHOCK.causes, (c) => c[1]), turnsToPanic = draws.next() < panic, panics = between(...PANIC_LASTS);
  spells.forEach(([regime, low, high], i) => {
    out.push({ regime, lasts: between(low, high), ...(i === shock ? { shock: cause } : {}) });
    if (regime === 'correction' && turnsToPanic) out.push({ regime: 'panic', lasts: panics });
  });
  return out;
}

/** Where in its season a session falls: the spell, and how many of its sessions came before. */
export function spellAt(season: readonly Spell[], session: number): { spell: Spell; day: number } {
  let day = session;
  for (const spell of season) { if (day < spell.lasts) return { spell, day }; day -= spell.lasts; }
  return { spell: season.at(-1)!, day };
}
