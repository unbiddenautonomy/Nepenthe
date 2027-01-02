import type { Happening } from './happened.ts';

/** One line of the squawk. `by` marks a line that a model wrote, once there is one. */
export interface Line extends Pick<Happening, 'key' | 'time' | 'text' | 'of' | 'id'> { by?: 'model' }
/** What a line gives way to. A visitor's own trades come before their alerts, those before the news, and the news before what is only close. */
const RANK: Record<Line['of'], number> = { trade: 4, alert: 3, news: 2, session: 2, watch: 1 };
/** Real milliseconds: the least a line stands, the least before a weightier one may take its place, and the longest one may wait before it is old. */
const STANDS = 3200, YIELDS = 900, OLD = 15_000;
/** Market seconds after which a line about prices or news is old, because the day may be run fast or skipped through. */
const PASSED = 600;
/** What a line is about. An order is one thing, whatever becomes of it. */
const about = (l: Line): string => (l.of === 'trade' ? l.key.split(' ').slice(0, 2).join(' ') : l.key);

/**
 * The squawk says one thing at a time. Lines queue for it, the weightiest first and of two alike the older, and each stands long
 * enough to be read. One that has waited too long is left to the list of what happened. It is told the time and never reads it.
 */
export class Squawk {
  private waits: { line: Line; since: number }[] = [];
  private on: { line: Line; since: number } | undefined;

  push(line: Line, now: number): void {
    // Later news of the same order replaces what was still waiting to be said of it, and of all else the day has left behind nothing is said.
    this.waits = [...this.waits.filter((w) => about(w.line) !== about(line) && (w.line.of === 'trade' || line.time - w.line.time < PASSED)), { line, since: now }];
  }

  /** The line to show now. */
  at(now: number): Line | undefined {
    this.waits = this.waits.filter((w) => now - w.since <= OLD);
    const next = this.waits.reduce<(typeof this.waits)[number] | undefined>((best, w) => (!best || RANK[w.line.of] > RANK[best.line.of] ? w : best), undefined);
    if (next && (!this.on || now - this.on.since >= this.least(next.line))) { this.on = { line: next.line, since: now }; this.waits = this.waits.filter((w) => w !== next); }
    return this.on?.line;
  }

  /** Milliseconds until it may have something else to say, or nothing when no line waits. */
  next(now: number): number | undefined { return this.waits.length && this.on ? Math.max(0, Math.min(...this.waits.map((w) => this.least(w.line))) - (now - this.on.since)) : undefined; }

  private least(line: Line): number { const { on } = this; return on && (RANK[line.of] > RANK[on.line.of] || about(line) === about(on.line) || (on.line.of !== 'trade' && line.time - on.line.time >= PASSED)) ? YIELDS : STANDS; }
}
