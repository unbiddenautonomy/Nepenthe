/**
 * The room's end of the line to the site, for when it stands in the site's window. It says how the lesson goes, and
 * passes on what the site asks for. The messages themselves are the site's own, in `src/lib/messages.ts`. In a tab of
 * its own the room has nobody to talk to, and is whole without it.
 */
import { joinSite, type ToProject } from '../../../src/lib/messages.ts';

export const ID = 'swarm-school', SIGNALS = ['generation', 'walking', 'champion'] as const, CONTROLS = ['creature', 'floor', 'swarm'] as const;
/** Milliseconds between two reports on the same thing. */
const EVERY = 1000;
export interface Progress { generation: number; /** 0 to 1, the share of the swarm that walks. */ walking: number; /** Body lengths. */ champion: number }
type Send = (name: (typeof SIGNALS)[number], value: number) => void;

/** Says only what is new: the lesson once a second at most, and the champion when it has gone further than any before it. */
export class Signals {
  #send: Send; #said: { generation?: number; walking?: number } = {}; #at = -Infinity; #best = 0;
  constructor(send: Send) { this.#send = send; }
  tell({ generation, walking, champion }: Progress, now: number): void {
    const far = Math.round(champion * 10) / 10, share = Math.round(walking * 100) / 100;
    if (far > this.#best) { this.#best = far; this.#send('champion', far); }
    if (now - this.#at < EVERY) return;
    this.#at = now;
    for (const [name, value] of [['generation', generation], ['walking', share]] as const) if (this.#said[name] !== value) { this.#said[name] = value; this.#send(name, value); }
  }
  /** Another swarm, which has its own best to beat. */
  again(): void { this.#best = 0; this.#said = {}; }
}

/** The site is only spoken to when it is the page around this one, from the same address. */
const inside = (): boolean => { try { return window.parent !== window && window.parent.location.origin === location.origin; } catch { return false; } };
export function joined(obey: (message: ToProject) => void): Signals {
  const send = inside() ? joinSite({ id: ID, siteOrigin: location.origin, onMessage: obey }) : null;
  return new Signals((name, value) => send?.({ v: 1, type: 'signal', id: ID, name, value }));
}
