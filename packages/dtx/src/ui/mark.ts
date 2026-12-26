import { createSignal } from 'solid-js';
import type { About } from '../contract/feed.ts';

/**
 * How an instrument is written. The feed says whether its prices are simulated, and that alone puts the mark on every name.
 * Text on a canvas, in a title or in a file goes through here too, so no screen can decide it for itself.
 */
const [feed, setFeed] = createSignal<{ simulated: boolean; names: ReadonlyMap<string, string> }>({ simulated: true, names: new Map() });
export const nameFrom = (about: Pick<About, 'simulated' | 'instruments'>): void => { setFeed({ simulated: about.simulated, names: new Map(about.instruments.map((i) => [i.id, i.kind === 'index' ? i.name : i.id])) }); };
export const marked = (): boolean => feed().simulated;
/** A share goes by its symbol and an index by its name. */
export const called = (id: string): string => feed().names.get(id) ?? id;
/** Any words that name a real company, index or sector, with the mark while the feed is simulated. */
export const withMark = (words: string): string => `${words}${marked() ? '™' : ''}`;
export const named = (id: string): string => withMark(called(id));
