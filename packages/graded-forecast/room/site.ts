/**
 * The room's end of the line to the site, for when it stands in the site's window. It says how the weather was graded, and
 * does what the site asks for. The messages themselves are the site's own, in `src/lib/messages.ts`. In a tab of its own
 * the room has nobody to talk to, and is whole without it.
 */
import { joinSite, type ToProject } from '../../../src/lib/messages.ts';
import { RIVALS, type Outcome, type Rival } from '../core/bets.ts';

export const ID = 'graded-forecast', SIGNALS = ['closest', 'bet', 'reading'] as const, CONTROLS = ['city', 'truth'] as const;
export type Tell = (name: (typeof SIGNALS)[number], value: string | number) => void;

/** Who was closest to a reading. Null when nobody can be graded. */
export function closest({ temp, said }: Pick<Outcome, 'temp' | 'said'>): Rival | null {
  const off = (r: Rival) => Math.abs(said[r]! - temp!);
  return temp === null ? null : RIVALS.filter((r) => said[r] !== null).sort((a, b) => off(a) - off(b))[0] ?? null;
}

/** The site is only spoken to when it is the page around this one, which index.html finds out before the first paint. */
export function joined(obey: (message: ToProject) => void): Tell {
  if (!('framed' in document.documentElement.dataset)) return () => {};
  const send = joinSite({ id: ID, siteOrigin: location.origin, onMessage: obey }), said: Record<string, string | number> = {};
  // Only what is new.
  return (name, value) => { if (said[name] !== value) { said[name] = value; send({ v: 1, type: 'signal', id: ID, name, value }); } };
}
