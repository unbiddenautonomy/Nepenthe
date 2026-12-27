/** The correction bench: ECMWF's AI model plus its average miss over the last so many days, for any number of days. */
import { SLOTS, TEMPERATURE, type City, type Place, type Slot } from './pack.ts';
import { running } from './running.ts';
import { belongs, everyone } from './score.ts';

export const SHORTEST = 3, LONGEST = 240, OURS = 30;
/** The memories on the curve, closer together where they are short. */
export const MEMORIES: readonly number[] = [3, 4, 5, 6, 7, 8, 10, 12, 14, 17, 20, 25, 30, 36, 43, 52, 62, 75, 90, 105, 120, 145, 170, 200, 240];
const FEWEST = 60;

type Said = Record<Slot, Float64Array>;
export interface Bench {
  /** How many forecasts it is graded on. They are the ones that the league grades. */
  n: number;
  /** The average miss of the AI model alone, of our best model, and of the fix with thirty days. They are the league's numbers. */
  ai: number; best: number; thirty: number;
  /**
   * The average miss with a memory of so many days. After a gap in the readings a short memory can speak sooner than a long
   * one, so each is set against thirty days on the forecasts that both of them made. NaN with too few of those.
   */
  miss: (days: number) => number;
}

export function bench(city: City, place: Pick<Place, 'live'>, lead: number): Bench {
  const graded: { slot: Slot; run: number; read: number }[] = [], inPeriod = belongs(city, 'replayed'), all = { am: everyone(city, place, 'am', lead), pm: everyone(city, place, 'pm', lead) };
  for (const slot of SLOTS) {
    const read = city.column(`airport_${slot}`);
    for (let run = 0; run + lead < city.days; run++) if (inPeriod(run) && !Number.isNaN(read[run + lead]) && all[slot].every((s) => !Number.isNaN(s[run]))) graded.push({ slot, run, read: read[run + lead]! });
  }
  const average = (on: typeof graded, said: Said) => on.reduce((sum, { slot, run, read }) => sum + Math.abs(said[slot][run]! - read), 0) / on.length;
  const of = (name: (typeof TEMPERATURE)[number]): Said => { const i = TEMPERATURE.indexOf(name); return { am: all.am[i]!, pm: all.pm[i]! }; }, known = of('running'), thirty = average(graded, known);
  return {
    n: graded.length, ai: average(graded, of('ai')), best: average(graded, of('team')), thirty,
    miss(days) {
      const said: Said = { am: running(city, place, 'am', lead, days), pm: running(city, place, 'pm', lead, days) }, both = graded.filter(({ slot, run }) => !Number.isNaN(said[slot][run]));
      return both.length < FEWEST ? NaN : thirty + average(both, said) - average(both, known);
    },
  };
}

/** What the AI model missed by on each evening, and what a memory of so many days would have added to it. Both go by run. */
export function chased(city: City, place: Pick<Place, 'live'>, lead: number, days: number): { missed: Float64Array; added: Float64Array } {
  const said = city.column(`ai_pm_${lead}`), read = city.column('airport_pm'), fixed = running(city, place, 'pm', lead, days);
  return { missed: said.map((s, run) => (read[run + lead] ?? NaN) - s), added: fixed.map((x, run) => x - said[run]!) };
}
