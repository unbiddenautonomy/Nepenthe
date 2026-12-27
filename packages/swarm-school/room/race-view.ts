/** A race on the field: the visitor's champion and a house creature, at the same watching speed as a replay. */
import type { Ground } from '../core/ground.ts';
import { floorHeight } from '../core/ground.ts';
import { Race, type Racer } from '../core/race.ts';
import { SPEC } from '../core/spec.ts';
import { WATCH } from '../gpu/scheduler.ts';
import { drawRacers } from './plain-field.ts';
import type { Theme } from './placeholders.ts';

export class RaceView {
  readonly race: Race; #ground: Ground; #last = 0; #owed = 0; #names: readonly [string, string];
  constructor(mine: Racer, house: Racer, ground: Ground, names: readonly [string, string]) { this.race = new Race([mine, house], ground); this.#ground = ground; this.#names = names; }

  /** Moves the race on by the time that has passed. */
  frame(now: number): void {
    const { tick, dt } = SPEC.world;
    if (this.#last) this.#owed = Math.min(4 * tick, this.#owed + ((now - this.#last) * WATCH.speed) / (1000 * dt));
    this.#last = now;
    const steps = tick * Math.floor(this.#owed / tick);
    if (steps) { this.#owed -= steps; this.race.step(steps); }
  }
  /** `wide` is how many units the field shows at least. Both racers stay in sight. */
  draw(canvas: HTMLCanvasElement, theme: Theme, wide: number, floorAt: number, sharp: number): void {
    const [a, b] = this.race.distances().map((d, i) => d * SPEC.floor.cell + this.race.lanes[i]!.frame.startX) as [number, number], x = (a + b) / 2, across = Math.max(wide, Math.abs(a - b) * 1.6);
    drawRacers(canvas, this.#ground, this.race.lanes, this.#names, { x, y: floorHeight(this.#ground, x) + (0.5 - floorAt) * across * (canvas.height / canvas.width), wide: across }, theme, sharp);
  }
  /** Who won, in a sentence. A square is one square of the drawing grid. */
  get result(): string {
    const [mine, house] = this.race.distances() as [number, number], squares = (n: number) => `${Math.round(n)} square${Math.round(n) === 1 ? '' : 's'}`, gap = Math.abs(mine - house);
    return `${this.#names[0]} went ${squares(mine)} and ${this.#names[1].toLowerCase()} went ${squares(house)}. ${mine > house ? 'Yours wins' : 'The house wins'}${gap < 1 ? ' by less than a square' : ''}.`;
  }
}
