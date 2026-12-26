/** Undo for the layout and the settings. Each step is the state before it, and orders never enter here. */
export interface History<T> { past: { was: T; what: string }[]; next: { was: T; what: string }[] }
const MOST = 100;
export const fresh = <T>(): History<T> => ({ past: [], next: [] });
/** Notes a change. A run of the same one, such as a drag, is a single step. */
export const note = <T>(h: History<T>, was: T, what: string, again = false): History<T> => (again && h.past.at(-1)?.what === what ? { past: h.past, next: [] } : { past: [...h.past, { was, what }].slice(-MOST), next: [] });
export function back<T>(h: History<T>, now: T): { history: History<T>; to: T; what: string } | undefined {
  const last = h.past.at(-1);
  return last && { history: { past: h.past.slice(0, -1), next: [...h.next, { was: now, what: last.what }] }, to: last.was, what: last.what };
}
export function again<T>(h: History<T>, now: T): { history: History<T>; to: T; what: string } | undefined {
  const last = h.next.at(-1);
  return last && { history: { past: [...h.past, { was: now, what: last.what }], next: h.next.slice(0, -1) }, to: last.was, what: last.what };
}
