import type { Group, Least, Node, PaneAt, Part, Stack } from './layout.ts';
import type { Interval } from '../contract/feed.ts';
import type { Aid, ChartType, StudyAt } from './charts.ts';

/** What a pane remembers of its own, for when no link says otherwise. */
export interface Content { name?: string; interval?: Interval; /** A choice inside the pane, such as which list it shows. */ choice?: string; /** How a chart draws its bars, the lens it is on, the names it compares with, and the drawing aids that are on. */ type?: ChartType; lens?: string; versus?: readonly string[]; aids?: readonly Aid[]; /** Whether its drawing tools and its vital signs are out, once a hand has said so. */ tools?: boolean; signs?: boolean; /** The studies changed under each lens. They are here only while a layout is kept or sent, and otherwise where undo can reach them. */ sets?: Readonly<Record<string, StudyAt[]>>; /** The column its rows are in order of, with a minus for the largest first. */ sort?: string }
export type Density = 'comfortable' | 'compact' | 'pro';

export const SPACES = ['Trade', 'Charts', 'Options', 'Flow', 'Markets', 'News', 'Study', 'Play'] as const;
/** The panes that are built, and the least room each can work in. */
export const KINDS: Record<string, Least> = {
  WL: { w: 200, h: 120 }, Q: { w: 220, h: 120 }, GP: { w: 300, h: 180 }, TAPE: { w: 190, h: 100 }, TICKET: { w: 264, h: 160 }, LAD: { w: 250, h: 160 }, CHG: { w: 260, h: 56 }, POS: { w: 260, h: 56 }, ORD: { w: 260, h: 56 }, TRD: { w: 260, h: 56 }, FUNDS: { w: 240, h: 56 }, GLOB: { w: 240, h: 160 }, BRD: { w: 300, h: 200 }, IDX: { w: 220, h: 140 }, HEAT: { w: 300, h: 180 }, SECT: { w: 300, h: 160 }, MOV: { w: 280, h: 160 }, FLOW: { w: 280, h: 180 }, SCAN: { w: 300, h: 200 }, ALERT: { w: 300, h: 110 }, DES: { w: 260, h: 160 },
  LAY: { w: 240, h: 140 }, KEYS: { w: 260, h: 140 }, HELP: { w: 260, h: 140 }, FEED: { w: 240, h: 140 }, SOON: { w: 240, h: 140 }, SCENE: { w: 240, h: 160 }, XRAY: { w: 300, h: 200 }, SCORE: { w: 260, h: 160 },
};
/** Panes about the account keep together, in as many pixels as three rows need. */
export const ACCOUNT = new Set(['POS', 'ORD', 'TRD', 'FUNDS', 'CHG', 'ALERT']), ACCOUNT_TALL = 172;
export const leastFor = (p: PaneAt): Least => KINDS[p.kind] ?? { w: 240, h: 120 };

/** Builds a workspace in a line or two. A pane is written as its kind, and the ids come from the workspace. */
function maker(space: number) {
  let n = 0;
  const content: Record<string, Content> = {};
  const pane = (kind: string, link: Group, holds?: Content): PaneAt => { const id = `w${space}-${++n}`; if (holds) content[id] = holds; return { id, kind, link }; };
  const stack = (...panes: PaneAt[]): Stack => ({ id: `w${space}-s${++n}`, panes, at: 0 });
  const split = (way: 'row' | 'column', ...parts: [Node, number, 'px'?][]): Node => ({ id: `w${space}-x${++n}`, way, parts: parts.map(([node, size, px]): Part => ({ node, size, ...(px ? { px: true } : {}) })) });
  return { content, pane, stack, split };
}
export interface Space { root: Node; content: Record<string, Content> }

/** The eight workspaces as they come. Trade is calm for a first visit, and the two denser settings bring in the rest. */
export function spaceAsMade(at: number, density: Density): Space {
  const { content, pane, stack, split } = maker(at), only = (kind: string, link: Group, holds?: Content) => stack(pane(kind, link, holds));
  const made = (): Node => {
    if (at === 1 && density === 'comfortable') return split('row', [only('WL', 1), 304, 'px'], [split('column', [only('GP', 1), 1], [only('POS', 0), 56, 'px']), 1], [only('TICKET', 1), 296, 'px']);
    if (at === 1) return split('row', [only('WL', 1), 304, 'px'], [split('column', [only('GP', 1), 1], [stack(pane('POS', 0), pane('ORD', 0), pane('TRD', 0), pane('FUNDS', 0), pane('ALERT', 0)), 172, 'px']), 1], [split('column', [only('TICKET', 1), 474, 'px'], [stack(pane('LAD', 1), pane('Q', 1)), 1]), 306, 'px']);
    if (at === 2) {
      // Four charts of one name would say its vital signs four times.
      const one = (interval: Interval) => only('GP', 2, { interval, signs: false }), grid = (a: Interval, b: Interval) => split('column', [one(a), 1], [one(b), 1]);
      return split('row', [only('WL', 2), 248, 'px'], [grid('1m', '5m'), 1], [grid('15m', '1d'), 1]);
    }
    if (at === 4) return split('row', [only('Q', 1), 320, 'px'], [split('column', [only('GP', 1), 1], [only('POS', 0), 56, 'px']), 1], [only('TAPE', 1), 280, 'px']);
    if (at === 5) return split('row', [split('column', [stack(pane('IDX', 1), pane('WL', 1)), 1], [only('BRD', 1), 318, 'px']), 304, 'px'], [split('column', [stack(pane('HEAT', 1), pane('SECT', 1), pane('SCAN', 1)), 1.15], [only('GP', 1), 1]), 1], [split('column', [stack(pane('MOV', 1), pane('FLOW', 1)), 1], [stack(pane('GLOB', 1), pane('DES', 1)), 1]), 320, 'px']);
    if (at === 8) return split('row', [only('SCENE', 0), 1]);
    return split('row', [only('SOON', 0, { choice: SPACES[at - 1]! }), 1]);
  };
  const root = made();
  return { root: 'parts' in root && root.parts.length === 1 ? root.parts[0]!.node : root, content };
}
