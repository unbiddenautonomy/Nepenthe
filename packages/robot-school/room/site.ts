/**
 * The room's end of the line to the site, for when it stands in the site's window. It says which method plays, how each
 * episode ends and how long a plan takes, and passes on what the site asks for. The messages themselves are the site's
 * own, in `src/lib/messages.ts`. In a tab of its own the room has nobody to talk to, and is whole without it.
 */
import { joinSite, type ToProject } from '../../../src/lib/messages.ts';
import { PROBLEMS, type Problem } from '../core/feast/game.ts';
import { METHODS, type Method } from '../core/spec.ts';

export const ID = 'robot-school', SIGNALS = ['method', 'outcome', 'plan_ms'] as const, CONTROLS = ['method', 'steps', 'lesson'] as const;
/** What the site may ask the dial for. */
export const STEPS_ASKED = [1, 2, 4, 8] as const;
/** Milliseconds between two reports on how long a plan takes. */
const EVERY = 1000;
type Send = (name: (typeof SIGNALS)[number], value: number | string) => void;

/** Says only what is new: the method when it changes, every ending once, and the time of a plan once a second at most. */
export class Signals {
  #send: Send; #method = ''; #at = -Infinity;
  constructor(send: Send) { this.#send = send; }
  method(now: Method): void { if (now !== this.#method) { this.#method = now; this.#send('method', now); } }
  outcome({ success, tipped }: { success: boolean; tipped: number }): void { this.#send('outcome', success ? 'success' : tipped ? 'tipped' : 'timeout'); }
  plan(ms: number, now: number): void { if (now - this.#at >= EVERY) { this.#at = now; this.#send('plan_ms', Math.round(ms * 10) / 10); } }
}

export type Asked = { method: Method } | { steps: number } | { lesson: Problem };
/** What a control asks for, or null when the room has no such thing. */
export function readControl({ name, value }: { name: string; value?: number | string }): Asked | null {
  if (name === 'method') { const method = METHODS.find((m) => m === value); return method ? { method } : null; }
  if (name === 'lesson') { const lesson = PROBLEMS.find((l) => l === value); return lesson ? { lesson } : null; }
  if (name === 'steps') { const steps = STEPS_ASKED.find((k) => k === Number(value)); return steps ? { steps } : null; }
  return null;
}

export interface Line { signals: Signals; /** Takes what the site has said so far, and everything after it. */ listen(obey: (message: ToProject) => void): void }
/** The site is only spoken to when it is the page around this one, which index.html finds out before the first paint. It greets a page that has just loaded, so the line opens before the room is there, and holds what it hears. */
export function openLine(): Line {
  const waiting: ToProject[] = []; let obey = (message: ToProject): void => { waiting.push(message); };
  const send = 'framed' in document.documentElement.dataset ? joinSite({ id: ID, siteOrigin: location.origin, onMessage: (message) => obey(message) }) : null;
  return { signals: new Signals((name, value) => send?.({ v: 1, type: 'signal', id: ID, name, value })), listen(now) { obey = now; for (const message of waiting.splice(0)) now(message); } };
}
