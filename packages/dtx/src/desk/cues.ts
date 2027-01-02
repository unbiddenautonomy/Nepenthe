import type { Cue, CueAbout, Result, World } from '../contract/feed.ts';

/** How the outside causes read: how far each has gone, how unusual that is, and which names it is known to move. Nothing here knows more than a screen may. */
export interface Moved {
  cue: CueAbout; now: Cue;
  /** Since yesterday's close, overnight, and since this morning: in percent, or in the cue's own unit when it is an interest rate or a flow of money. */
  all: number; night: number; day: number;
  /** The whole of it in usual days, above 0 when it went up. */
  usual: number;
}
/** An interest rate moves by points and money by crore, because a percentage of either says little. */
const plainly = (c: CueAbout): boolean => c.unit === 'percent' || c.unit === 'crore';

export function movedOf(cue: CueAbout, now: Cue): Moved {
  const by = (to: number, from: number) => (plainly(cue) ? to - from : from ? (to / from - 1) * 100 : 0), { by: usual, plain } = cue.usual, far = now.last - now.previousClose;
  return { cue, now, all: by(now.last, now.previousClose), night: by(now.open, now.previousClose), day: by(now.last, now.open), usual: plain ? far / usual : now.previousClose ? far / now.previousClose / usual : 0 };
}
/** All of them, in the order of the feed. */
export const movesOf = (abouts: readonly CueAbout[], { cues }: World): Moved[] => abouts.flatMap((a) => { const now = cues.find((c) => c.id === a.id); return now ? [movedOf(a, now)] : []; });
/** The one that has gone furthest for what is usual of it. */
export const loudest = (all: readonly Moved[]): Moved | undefined => all.reduce<Moved | undefined>((a, m) => (!a || Math.abs(m.usual) > Math.abs(a.usual) ? m : a), undefined);

/** What is said after a change. */
export const unitOf = ({ unit }: CueAbout): string => (unit === 'percent' ? ' points' : unit === 'crore' ? ' crore' : '%');
/** Digits of a change. */
export const finely = ({ unit }: CueAbout): number => (unit === 'crore' ? 0 : 2);

/** Under this many usual days a cause has hardly moved, and from this many it is a large move. */
const STILL = 0.25, LARGE = 1.5;
/** How a move compares with a usual day, in words. */
export function sizeOf(usual: number): string {
  const by = Math.abs(usual);
  return by < STILL ? 'hardly moved' : by < 0.75 ? 'a small move' : by < LARGE ? 'about a usual day' : by < 2.5 ? 'twice a usual day' : `${Math.round(by)} times a usual day`;
}
/** The causes that are known to move one name, each with the way it pushes now: above 0 is up. */
export const pushesOn = (id: string, all: readonly Moved[]): { of: Moved; way: 1 | -1 }[] => all.flatMap((of) => { const way = of.cue.lifts.includes(id) ? 1 : of.cue.hurts.includes(id) ? -1 : 0; return way ? [{ of, way: way * (of.usual < 0 ? -1 : 1) as 1 | -1 }] : []; });

/** Results in the order a reader wants them: those of today, those told last evening, and those still to come. */
const ORDER = { 'today': 0, 'last evening': 1, 'this evening': 2 } as const;
export const WHEN: Record<Result['when'], string> = { 'today': 'Today, while the exchange is open', 'last evening': 'Told last evening', 'this evening': 'This evening, after the close' };
export const groupsOf = (results: readonly Result[]): { when: Result['when']; all: Result[] }[] => (Object.keys(ORDER) as Result['when'][]).map((when) => ({ when, all: results.filter((r) => r.when === when) })).filter((g) => g.all.length);
