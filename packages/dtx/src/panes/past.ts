/** What each name did before today, for every pane that sets today against it. */
import { createSignal, onCleanup, type Accessor } from 'solid-js';
import type { Before, Feed } from '../contract/feed.ts';
import { useShell } from '../shell/state.ts';

const DAY = 86_400;
/** It stays the same all day, so each feed is asked once. */
const pasts = new WeakMap<Feed, { today: number; all: Promise<ReadonlyMap<string, Before>> }>();
function pastOf(feed: Feed): Promise<ReadonlyMap<string, Before>> {
  const { time } = feed.clock(), today = time - time % DAY, had = pasts.get(feed);
  if (had?.today === today) return had.all;
  const all = feed.before().then((every) => new Map(every.map((b) => [b.id, b])));
  pasts.set(feed, { today, all });
  return all;
}
export function createPast(): Accessor<ReadonlyMap<string, Before>> {
  const { feed } = useShell(), [all, setAll] = createSignal<ReadonlyMap<string, Before>>(new Map());
  let gone = false;
  onCleanup(() => { gone = true; });
  void pastOf(feed).then((a) => { if (!gone) setAll(a); });
  return all;
}
