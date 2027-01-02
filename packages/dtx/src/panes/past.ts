/** What each name did before today, for every pane that sets today against it. */
import { createSignal, onCleanup, type Accessor } from 'solid-js';
import type { Before } from '../contract/feed.ts';
import { pastOf } from '../shell/readings.ts';
import { useShell } from '../shell/state.ts';

export function createPast(): Accessor<ReadonlyMap<string, Before>> {
  const { feed } = useShell(), [all, setAll] = createSignal<ReadonlyMap<string, Before>>(new Map());
  let gone = false;
  onCleanup(() => { gone = true; });
  void pastOf(feed).then((a) => { if (!gone) setAll(a); });
  return all;
}
