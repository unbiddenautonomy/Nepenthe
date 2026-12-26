import type { Bar } from '../chart/bars.ts';

export const FAMILIES = ['Trend', 'Momentum', 'Volatility', 'Volume', 'Order flow'] as const;
export type Family = (typeof FAMILIES)[number];
export interface Input { name: string; at: number; least: number; most: number; step?: number }
/** `line` joins its points, `dots` does not, `bars` rise from nothing, and `signed` ones hang below it too. */
export interface Line { name: string; as: 'line' | 'dots' | 'bars' | 'signed'; ink: Ink; /** Drawn this many bars ahead of its own, or behind. */ shift?: number }
/** A colour by its job. `way` is up or down by the line's own sign or side, and `candle` by its bar's. */
export type Ink = 'first' | 'second' | 'third' | 'soft' | 'up' | 'down' | 'way' | 'candle';
/** What the readings are made from: every bar with every line's numbers, and the place being read. */
export interface Seen { bars: readonly Bar[]; lines: readonly (readonly number[])[]; at: number; inputs: readonly number[]; /** Writes a price. */ money: (n: number) => string }

/** A pure rule over bars: no screen, no clock and no chance. `make` gives a counter that is told each bar once with `keep`, and the last one as often as it changes. */
export interface Study {
  key: string; name: string; /** As the chart's corner calls it. */ short: string; family: Family; /** Other words people look for. */ words?: string;
  inputs: readonly Input[]; lines: readonly Line[];
  /** On the candles, under them on the volume's own scale, or in a pane of its own. */
  place: 'price' | 'foot' | 'pane';
  /** Levels worth marking, the span to show at least, and two lines to fill between. */
  guides?: readonly number[]; span?: readonly [number, number]; fill?: readonly [number, number];
  /** How its numbers are written. Prices follow the instrument. */
  as: 'price' | 'plain' | 'percent' | 'shares' | 'times'; places?: number;
  /** What it needs beyond candles. */
  needs?: 'sides' | 'days';
  make(...inputs: number[]): (bar: Bar, keep: boolean) => readonly number[];
  /** One line in plain words on what it says now. */
  says(seen: Seen): string;
}

/** A study at work on one chart. Each new bar, and each change of the last, costs the same however many came before. */
export class Running {
  readonly study: Study;
  readonly inputs: readonly number[];
  /** A column for each line. */
  lines: number[][] = [];
  private bars: Bar[] = [];
  private counter: ReturnType<Study['make']>;

  constructor(study: Study, inputs: readonly number[] = []) {
    this.study = study;
    this.inputs = study.inputs.map((i, n) => Math.max(i.least, Math.min(i.most, inputs[n] ?? i.at)));
    this.counter = study.make(...this.inputs);
  }

  /** Begins again on other bars. */
  set(bars: readonly Bar[]): void {
    this.counter = this.study.make(...this.inputs);
    this.bars = [...bars];
    this.lines = this.study.lines.map(() => new Array<number>(bars.length).fill(NaN));
    bars.forEach((b, i) => { this.write(i, this.counter(b, i < bars.length - 1)); });
  }
  /** The last bar as it is now, or the one after it. */
  hear(bar: Bar): void {
    const last = this.bars[this.bars.length - 1];
    if (last && last.time === bar.time) this.bars[this.bars.length - 1] = bar;
    else { if (last) this.counter(last, true); this.bars.push(bar); }
    this.write(this.bars.length - 1, this.counter(bar, false));
  }
  says(money: (n: number) => string, at = this.bars.length - 1): string { return this.lines.length && at >= 0 && at < this.bars.length ? this.study.says({ bars: this.bars, lines: this.lines, at, inputs: this.inputs, money }) : ''; }

  private write(at: number, now: readonly number[]): void { this.lines.forEach((l, i) => { l[at] = now[i] ?? NaN; }); }
}
