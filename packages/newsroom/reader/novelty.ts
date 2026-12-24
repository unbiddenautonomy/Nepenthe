import { dot, plain } from './rooms.ts';

/** Lines printed longer ago than this are no longer the same news: two minutes, in ticks. */
export const RECENT = 1200;
const fromCloseness = (near: number, fresh: number, same: number): number => Math.round(100 * Math.max(0, Math.min(1, (same - near) / (same - fresh))));

/** How new a line is, from 0 for a repeat to 100, against recent lines about the same ticker. Worked out on the device and stored with the verdict. */
export const noveltyOf = (vector: ArrayLike<number>, recent: ArrayLike<number>[]): number => fromCloseness(Math.max(-1, ...recent.map((r) => dot(vector, r))), 0.5, 0.9);

const LITTLE = new Set('the a an at in on of to is are it its and for by with from has have as that this'.split(' '));
/** The same without a model, by the words two lines share. It is the baseline the model's novelty is shown beside. */
export function noveltyByWords(text: string, recent: string[]): number {
  const bag = (t: string) => new Set(plain(t).trim().split(' ').filter((w) => w && !LITTLE.has(w))), mine = bag(text);
  return fromCloseness(Math.max(0, ...recent.map((r) => { const other = bag(r), both = [...mine].filter((w) => other.has(w)).length; return both / Math.max(1, mine.size + other.size - both); })), 0.25, 0.8);
}
