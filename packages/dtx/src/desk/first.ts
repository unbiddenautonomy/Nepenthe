/** What a visitor has met already, and what would help them next. Nothing here is shown twice, and nothing is shown that was not asked for by what they are doing. */

/** `start` is the card at the door, `sent` the first order of their own, `tour` a tour taken to its end. The rest are hints. */
export const HINTS = ['keys', 'send', 'manage', 'slow', 'truth', 'lens', 'find'] as const;
export type Hint = (typeof HINTS)[number];
export const SEEN = ['start', 'sent', 'tour', ...HINTS] as const;
export type Seen = (typeof SEEN)[number];

/** What the visitor is doing now. */
export interface Doing {
  /** They have not sent an order yet, on this visit or an earlier one. */
  first: boolean;
  /** A ticket is open. */
  ticket: boolean;
  /** Orders sent, orders filled, and whether anything is held, today. */
  sent: number; filled: number; holds: boolean;
  /** Time was slowed for a headline. */
  slowed: boolean;
}
/** Each hint: when it would help, and when what it says has been done or has passed. The first that helps is the one to show. */
const USE: Record<Hint, { helps(d: Doing): boolean; over(d: Doing): boolean; /** It answers nothing the visitor just did, so it waits for a quiet moment. */ idle?: true }> = {
  keys: { helps: (d) => d.first && !d.ticket, over: (d) => d.ticket || !d.first },
  send: { helps: (d) => d.first && d.ticket, over: (d) => !d.ticket || !d.first },
  manage: { helps: (d) => d.filled > 0 && d.holds && !d.ticket, over: (d) => !d.holds || d.ticket },
  slow: { helps: (d) => d.slowed && !d.ticket && !d.first, over: (d) => d.ticket },
  truth: { helps: (d) => d.filled > 1 && !d.holds && !d.ticket, over: (d) => d.ticket },
  lens: { helps: (d) => d.sent > 0 && !d.ticket, over: (d) => d.ticket, idle: true },
  find: { helps: (d) => d.sent > 0 && !d.ticket, over: (d) => d.ticket, idle: true },
};
/** Real milliseconds: the longest a hint stands, and the quiet there has to be before one that answers nothing. */
const STANDS = 15_000, QUIET = 25_000;
/** These stand until what they say is done, because the visitor has nothing else to go by. */
const PATIENT = new Set<Hint>(['keys', 'send']);

/** One hint at a time. It is told the time and never reads it. */
export class Hints {
  private on: { hint: Hint; since: number } | undefined;
  private left = 0;

  /** The hint to show now. One that is shown is never shown again, so the caller keeps what was seen. */
  at(now: number, doing: Doing, seen: ReadonlySet<Seen>): Hint | undefined {
    const { on } = this;
    if (on && (USE[on.hint].over(doing) || (!PATIENT.has(on.hint) && now - on.since > STANDS))) this.close(now);
    // What answers the visitor's last step takes the place of a hint that only filled a quiet moment.
    const next = HINTS.find((h) => !seen.has(h) && USE[h].helps(doing) && !USE[h].over(doing) && (!USE[h].idle || (!this.on && now - this.left > QUIET)));
    if (next && next !== this.on?.hint && (!this.on || HINTS.indexOf(next) < HINTS.indexOf(this.on.hint))) this.on = { hint: next, since: now };
    return this.on?.hint;
  }
  close(now: number): void { if (this.on) { this.on = undefined; this.left = now; } }
}

export interface Box { left: number; top: number; right: number; bottom: number }
/** Where a note of some size stands beside what it is about: on the side that has the room, and never off the page. */
export function beside(at: Box, { w, h }: { w: number; h: number }, page: { w: number; h: number }, ways: readonly Side[] = ['right', 'below', 'above', 'left']): { x: number; y: number; side: Side | 'over'; /** Where its point is, along that side. */ tip: number } {
  const fits: Record<Side, boolean> = { right: at.right + GAP + w + EDGE <= page.w, left: at.left - GAP - w >= EDGE, below: at.bottom + GAP + h + EDGE <= page.h, above: at.top - GAP - h >= EDGE };
  const side = ways.find((s) => fits[s]) ?? 'over', cx = (at.left + at.right) / 2, cy = (at.top + at.bottom) / 2, within = (n: number, room: number, size: number) => Math.round(Math.max(EDGE, Math.min(room - size - EDGE, n)));
  const across = side === 'right' || side === 'left', y = across ? within(cy - h / 2, page.h, h) : side === 'below' ? Math.round(at.bottom + GAP) : side === 'above' ? Math.round(at.top - GAP - h) : within(cy - h / 2, page.h, h);
  const x = side === 'right' ? Math.round(at.right + GAP) : side === 'left' ? Math.round(at.left - GAP - w) : within(cx - w / 2, page.w, w);
  return { x, y, side, tip: across ? Math.max(ROUND, Math.min(h - ROUND, cy - y)) : Math.max(ROUND, Math.min(w - ROUND, cx - x)) };
}
export type Side = 'right' | 'left' | 'above' | 'below';
const GAP = 12, EDGE = 8, ROUND = 16;
