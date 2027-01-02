/**
 * The visitor's version of the track, and the one being heard. They are the same one, except while the visitor holds
 * "As written" or a guess, or lets the band follow as they type. Every control on the page changes the track here.
 */
import type { Home } from '../ask/change.ts';
import { History, type Step } from '../ask/history.ts';
import { place, type Control, type Version } from '../core/version.ts';

export class Desk {
  readonly past: History;
  private trying: Version | null = null;
  private readonly hear: (to: Version, was: Version, soon: boolean) => void; private readonly watching: (() => void)[] = [];

  constructor(start: Version, homeOf: (number: number) => Home, hear: (to: Version, was: Version, soon: boolean) => void) { this.past = new History(start, 'Where you came in', homeOf); this.hear = hear; }
  get version(): Version { return this.past.version; }
  get heard(): Version { return this.trying ?? this.version; }
  get home(): Home { return this.past.home; }
  watch(changed: () => void): void { this.watching.push(changed); }

  /** Makes a change that lasts. */
  change(version: Version, by?: string, text?: string): void { this.act(() => this.past.push(version, by, text)); }
  set(to: Partial<Record<Control, number>>, by?: string): void { this.change(place(this.version, to, this.home.own), by); }
  go(at: number): void { this.act(() => this.past.go(at)); }
  /** Goes back to a step, as long as it is still there and not ahead. */
  back(step: Step): void { const at = this.past.steps.indexOf(step); if (at >= 0 && at < this.past.at) this.go(at); }
  /** Plays another version for a while, or goes back to the visitor's own. `soon` does not wait for the next bar line. */
  try(version: Version | null, soon = false): void { const was = this.heard; this.trying = version; if (this.heard !== was) this.hear(this.heard, was, soon); }
  act(work: () => void): void { const was = this.heard; this.trying = null; work(); if (this.version !== was) this.hear(this.version, was, false); this.show(); }
  show(): void { for (const w of this.watching) w(); }
}
