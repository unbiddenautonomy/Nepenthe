import type { Clock, Paise, Tempo, Time } from '../contract/feed.ts';

/** How the day has run so far: how fast each stretch of it went, and what the account was worth. */
export interface Stretch { from: Time; to: Time; tempo: Tempo }
/** A speed that a visitor holds is drawn as the tempo it is nearest to. */
export const tempoOf = ({ speed, tempo }: Pick<Clock, 'speed' | 'tempo'>): Tempo => tempo ?? (speed >= 60 ? 'quiet' : speed >= 10 ? 'normal' : speed >= 2 ? 'moment' : 'hold');
const MINUTE = 60;

export class Ran {
  private readonly start: Time;
  readonly stretches: Stretch[] = [];
  /** What the account was worth at the end of each minute, in order. */
  readonly worth: [time: Time, paise: Paise][] = [];

  /** What the day did before the start was not run at any pace that a visitor saw. */
  constructor(start: Time = 0) { this.start = start; }

  /** Takes the clock and the account as they stand. Says whether there is anything new to draw. */
  hear(clock: Pick<Clock, 'speed' | 'tempo' | 'time'>, worth: Paise): boolean {
    const { time } = clock, last = this.stretches.at(-1), minute = Math.floor(time / MINUTE) * MINUTE, before = this.worth.at(-1);
    let fresh = false;
    if (time < this.start) return false;
    // A clock that stands still keeps the tempo it had.
    const tempo = clock.speed === 0 ? last?.tempo ?? 'hold' : tempoOf(clock);
    if (!last) { this.stretches.push({ from: time, to: time, tempo }); fresh = true; }
    else if (time > last.to) { if (last.tempo === tempo) last.to = time; else { this.stretches.push({ from: last.to, to: time, tempo }); fresh = true; } }
    if (!before || minute > before[0]) { this.worth.push([minute, worth]); fresh = true; } else before[1] = worth;
    return fresh;
  }
}
