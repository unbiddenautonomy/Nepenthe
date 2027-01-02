import type { SceneNow } from '../contract/play.ts';
import { panesOf } from './layout.ts';
import { asMade, read, type Saved, type Won } from './saved.ts';
import { spaceAsMade, SPACES } from './spaces.ts';

/** Where a desk keeps itself between visits. A page inside another may have nowhere. */
export interface Shelf { read(): string | null; write(text: string): void }
/** The names a scene is about, as a list of the visitor's own for as long as it is on. */
export const SCENE_LIST = 'This scene';
const MANY = 3;

/** A scene is played at the visitor's own desk, with their layouts, studies, keys and rules. The names it is on, its lines, its alerts and its pace belong to its own day, and are gone with it. */
export function sceneShelf(shelf: Shelf, { names }: Pick<SceneNow, 'names'>): Shelf {
  const first = names[0]!, kept = (): Saved => read(shelf.read(), first);
  return {
    read() {
      const { pace: _, ...mine } = kept(), { arranged } = mine, lists = Object.fromEntries(Object.entries(mine.content).map(([id, { name: _, versus: __, ...c }]) => [id, c]));
      const watching = SPACES.flatMap((_, i) => { const root = arranged.spaces[i + 1]; return panesOf(root === undefined ? spaceAsMade(i + 1, arranged.look.density).root : root ?? undefined); }).filter((p) => p.kind === 'WL').map((p) => p.id);
      for (const id of [...watching, 'pocket-markets']) lists[id] = { ...lists[id], choice: `+${SCENE_LIST}` };
      // Where the task is to find the name, a phone begins at the list of them.
      lists['pocket-tab'] = { choice: names.length > MANY ? 'Markets' : 'Chart' };
      lists['pocket-page'] = { choice: 'Chart' };
      const now: Saved = { ...mine, space: 1, content: lists, groups: asMade(first).groups, arranged: { ...arranged, drawings: {}, alerts: [], lists: [{ name: SCENE_LIST, ids: [...names] }, ...arranged.lists.filter((l) => l.name !== SCENE_LIST)] } };
      return JSON.stringify(now);
    },
    write(text) {
      const now = read(text, first), mine = kept(), after: Saved = { ...mine, won: now.won, calls: now.calls, seen: now.seen, arranged: { ...now.arranged, drawings: mine.arranged.drawings, alerts: mine.arranged.alerts, lists: now.arranged.lists.filter((l) => l.name !== SCENE_LIST) } };
      shelf.write(JSON.stringify(after));
    },
  };
}

/** What is known of a scene once it has been played to an end again. */
export const wonAfter = (was: Won | undefined, medal: Won['medal'], score: number): Won => ({ medal: was && was.medal > medal ? was.medal : medal, score: was ? Math.max(was.score, score) : score, times: (was?.times ?? 0) + 1 });
