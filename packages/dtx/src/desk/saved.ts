import { INTERVALS, type Interval } from '../contract/feed.ts';
import { AIDS, lensName, readDrawings, readLenses, readSets, readStudies, TYPES, type Drawing, type MyLens, type StudyAt } from './charts.ts';
import { readAlerts, type Alert } from './alerts.ts';
import { ACTION_NAMES, type Keys } from './keys.ts';
import { stacksOf, type Group, type Node, type PaneAt, type Part } from './layout.ts';
import { listName, type MyList } from './lists.ts';
import { MOST_RISK, RULES, type Rules } from './plan.ts';
import { SEEN, type Seen } from './first.ts';
import { readScans, type Scan } from './screen.ts';
import { KINDS, SPACES, type Content, type Density, type Space } from './spaces.ts';

export const ACCENTS = ['blue', 'cyan', 'violet', 'mint', 'amber', 'coral', 'lime'] as const;
export interface Look { theme: 'system' | 'day' | 'night'; accent: (typeof ACCENTS)[number]; density: Density; /** Grouped in lakh and crore, or in millions. */ grouping: 'lakh' | 'million'; /** How an order leaves a phone. A slide cannot happen by accident. */ send: 'slide' | 'tap'; /** Whether the desk may make a sound. It is silent until somebody asks for it. */ sound: boolean }
/** Market seconds a second that a visitor may hold. */
export const SPEEDS = [1, 5, 20, 60, 120] as const;
export type Speed = (typeof SPEEDS)[number];
/** What a link group passes on besides the name. */
export interface Carries { interval: boolean; crosshair: boolean; range: boolean }
export interface Kept { name: string; space: Space }

/** All that undo covers. A workspace that nobody has touched is left out, and comes as it was made. */
export interface Arranged { look: Look; keys: Keys; carries: Record<Exclude<Group, 0>, Carries>; spaces: Record<number, Node | null>; mine: Kept[]; /** The visitor's own lists of names. */ lists: MyList[]; /** Studies a visitor changed, by chart and lens, their own lenses, and what they drew on each name. */ studies: Record<string, StudyAt[]>; lenses: MyLens[]; drawings: Record<string, Drawing[]>; /** The visitor's own rules for trading. */ rules: Rules; /** Their own scans, and what they want to be told of. */ scans: Scan[]; alerts: Alert[] }
/** What a visitor has won in a scene: its best medal, its best score in paise, and how often it was played to an end. */
export interface Won { medal: 0 | 1 | 2 | 3; score: number; times: number }
/** How often guesses were right, out of how many, when the visitor said they were sure and when they did not. */
export interface Calls { sure: [right: number, of: number]; guess: [right: number, of: number] }
/** All that is kept on the device. */
export interface Saved { v: 1; arranged: Arranged; won: Record<string, Won>; calls: Calls; /** What the visitor has met already and is not shown again. */ seen: readonly Seen[]; /** What each pane holds, and what each group is on. Picking a name is no change to the desk, so undo leaves these alone. */ content: Record<string, Content>; groups: Record<Exclude<Group, 0>, { name: string; interval: Interval }>; space: number; /** The speed the visitor holds. Without one the director sets the pace. */ pace?: Speed }

const only: Carries = { interval: false, crosshair: false, range: false };
export const LOOK: Look = { theme: 'system', accent: 'blue', density: 'comfortable', grouping: 'lakh', send: 'slide', sound: false };
/** The second group comes with its crosshair linked, because the Charts workspace shows one name four ways. */
export const asMade = (name: string): Saved => ({
  v: 1, arranged: { look: LOOK, keys: {}, carries: { 1: only, 2: { ...only, crosshair: true }, 3: only, 4: only }, spaces: {}, mine: [], lists: [], studies: {}, lenses: [], drawings: {}, rules: RULES, scans: [], alerts: [] },
  won: {}, calls: { sure: [0, 0], guess: [0, 0] }, seen: [], content: {}, groups: { 1: { name, interval: '1m' }, 2: { name, interval: '5m' }, 3: { name, interval: '15m' }, 4: { name, interval: '1d' } }, space: 1,
});

// What comes back from a device or a link may be anything, so it is read field by field, and what does not fit is left out.
type Loose = Record<string, unknown>;
const thing = (x: unknown): Loose => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Loose : {});
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const oneOf = <T>(x: unknown, of: readonly T[]): T | undefined => of.find((o) => o === x);
const NAME = /^[A-Z0-9][A-Z0-9&-]{0,23}$/, ID = /^[a-z0-9-]{1,40}$/;
const text = (x: unknown, shape: RegExp): string | undefined => (typeof x === 'string' && shape.test(x) ? x : undefined);
const LIMITS = { depth: 8, panes: 24, kept: 40, lists: 20, names: 60, versus: 4 };

function readNode(x: unknown, seen: Set<string>, depth = 0): Node | undefined {
  const o = thing(x), id = text(o['id'], ID);
  if (!id || seen.has(id) || depth > LIMITS.depth) return undefined;
  seen.add(id);
  if ('parts' in o) {
    const way = oneOf(o['way'], ['row', 'column'] as const);
    const parts = list(o['parts']).flatMap((p): Part[] => { const l = thing(p), node = readNode(l['node'], seen, depth + 1), size = l['size']; return node && typeof size === 'number' && size > 0 && size < 1e5 ? [{ node, size, ...(l['px'] === true ? { px: true } : {}) }] : []; });
    return !way || !parts.length ? undefined : parts.length === 1 ? parts[0]!.node : { id, way, parts };
  }
  const panes = list(o['panes']).flatMap((p): PaneAt[] => {
    const l = thing(p), pane = text(l['id'], ID), kind = oneOf(l['kind'], Object.keys(KINDS)), link = oneOf(l['link'], [0, 1, 2, 3, 4] as const);
    if (!pane || !kind || link === undefined || seen.has(pane) || seen.size > LIMITS.panes * 3) return [];
    seen.add(pane);
    return [{ id: pane, kind, link }];
  });
  const at = o['at'];
  return panes.length ? { id, panes, at: typeof at === 'number' && Number.isInteger(at) && at >= 0 && at < panes.length ? at : 0 } : undefined;
}
const readWon = (x: unknown): Saved['won'] => Object.fromEntries(Object.entries(thing(x)).slice(0, 100).flatMap(([id, w]) => {
  const { medal, score, times } = thing(w), best = oneOf(medal, [0, 1, 2, 3] as const);
  return ID.test(id) && best !== undefined && Number.isSafeInteger(score) && Number.isSafeInteger(times) && (times as number) > 0 ? [[id, { medal: best, score: score as number, times: times as number }]] : [];
}));
function readCalls(x: unknown): Calls {
  const c = thing(x), pair = (y: unknown): [number, number] => { const [right, of] = list(y); return Number.isSafeInteger(right) && Number.isSafeInteger(of) && (right as number) >= 0 && (of as number) >= (right as number) ? [right as number, of as number] : [0, 0]; };
  return { sure: pair(c['sure']), guess: pair(c['guess']) };
}
function readContent(x: unknown): Record<string, Content> {
  return Object.fromEntries(Object.entries(thing(x)).filter(([id]) => ID.test(id)).slice(0, 400).map(([id, c]) => {
    const o = thing(c), name = text(o['name'], NAME), interval = oneOf(o['interval'], INTERVALS), choice = text(o['choice'], /^(!?\+?|#)[\p{L}\p{N}_][\p{L}\p{M}\p{N}_ ,&'’().-]{0,47}$/u), sort = text(o['sort'], /^-?[a-z]{1,12}$/);
    const type = oneOf(o['type'], TYPES), lens = typeof o['lens'] === 'string' ? lensName(o['lens']) : undefined, versus = list(o['versus']).flatMap((n) => text(n, NAME) ?? []).slice(0, LIMITS.versus), aids = AIDS.filter((a) => list(o['aids']).includes(a));
    const sets = Object.fromEntries(Object.entries(thing(o['sets'])).slice(0, 40).flatMap(([l, s]) => (lensName(l) === l ? [[l, readStudies(s)]] : [])));
    return [id, { ...(Object.keys(sets).length ? { sets } : {}), ...(typeof o['tools'] === 'boolean' ? { tools: o['tools'] } : {}), ...(typeof o['signs'] === 'boolean' ? { signs: o['signs'] } : {}), ...(type ? { type } : {}), ...(lens ? { lens } : {}), ...(versus.length ? { versus } : {}), ...(aids.length ? { aids } : {}), ...(name ? { name } : {}), ...(interval ? { interval } : {}), ...(choice ? { choice } : {}), ...(sort ? { sort } : {}) }];
  }));
}
const readSpace = (x: unknown): Space | undefined => { const o = thing(x), root = readNode(o['root'], new Set()); return root && { root, content: readContent(o['content']) }; };

export function read(written: string | null | undefined, name: string): Saved {
  const made = asMade(name);
  let o: Loose;
  try { o = thing(JSON.parse(written ?? '')); } catch { return made; }
  if (o['v'] !== 1) return made;
  const a = thing(o['arranged']), look = thing(a['look']), carries = thing(a['carries']), groups = thing(o['groups']), spaces = thing(a['spaces']), keys = thing(a['keys']), rules = thing(a['rules']), risk = rules['risk'];
  const each = <T>(f: (g: 1 | 2 | 3 | 4) => T) => ({ 1: f(1), 2: f(2), 3: f(3), 4: f(4) });
  const pace = oneOf(o['pace'], SPEEDS);
  return {
    v: 1, ...(pace ? { pace } : {}), space: oneOf(o['space'], SPACES.map((_, i) => i + 1)) ?? 1, content: readContent(o['content']), won: readWon(o['won']), calls: readCalls(o['calls']), seen: SEEN.filter((s) => list(o['seen']).includes(s)),
    groups: each((g) => { const l = thing(groups[g]); return { name: text(l['name'], NAME) ?? name, interval: oneOf(l['interval'], INTERVALS) ?? made.groups[g].interval }; }),
    arranged: {
      look: {
        theme: oneOf(look['theme'], ['system', 'day', 'night'] as const) ?? LOOK.theme, accent: oneOf(look['accent'], ACCENTS) ?? LOOK.accent,
        density: oneOf(look['density'], ['comfortable', 'compact', 'pro'] as const) ?? LOOK.density, grouping: oneOf(look['grouping'], ['lakh', 'million'] as const) ?? LOOK.grouping, send: oneOf(look['send'], ['slide', 'tap'] as const) ?? LOOK.send, sound: look['sound'] === true,
      },
      keys: Object.fromEntries(ACTION_NAMES.flatMap((k) => { const key = text(keys[k], /^(Mod\+)?(Shift\+)?(\S|[A-Z][A-Za-z0-9]{1,12})$/); return key ? [[k, key]] : []; })),
      carries: each((g) => { const l = thing(carries[g]), was = made.arranged.carries[g]; return { interval: l['interval'] === true, crosshair: typeof l['crosshair'] === 'boolean' ? l['crosshair'] : was.crosshair, range: l['range'] === true }; }),
      spaces: Object.fromEntries(SPACES.flatMap((_, i): [number, Node | null][] => { const at = i + 1, was = spaces[at]; if (was === null) return [[at, null]]; const root = readNode(was, new Set()); return root ? [[at, root]] : []; })),
      mine: list(a['mine']).slice(0, LIMITS.kept).flatMap((m) => { const l = thing(m), called = text(l['name'], /^.{1,40}$/), space = readSpace(l['space']); return called && space ? [{ name: called, space }] : []; }),
      lists: list(a['lists']).slice(0, LIMITS.lists).flatMap((m) => { const l = thing(m), called = typeof l['name'] === 'string' ? listName(l['name']) : undefined; return called ? [{ name: called, ids: [...new Set(list(l['ids']).flatMap((i) => text(i, NAME) ?? []))].slice(0, LIMITS.names) }] : []; }),
      studies: readSets(a['studies']), lenses: readLenses(a['lenses']), drawings: readDrawings(a['drawings']), scans: readScans(a['scans']), alerts: readAlerts(a['alerts']),
      rules: { risk: typeof risk === 'number' && Number.isInteger(risk) && risk > 0 && risk <= MOST_RISK ? risk : RULES.risk, click: rules['click'] === true },
    },
  };
}

/** A layout as a piece of a web address, and back. It holds the arrangement and nothing of the account. */
export const toLink = (space: Space): string => btoa(JSON.stringify(space).replaceAll(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export function fromLink(code: string): Space | undefined {
  if (code.length > 20_000) return undefined;
  try { return readSpace(JSON.parse(atob(code.replaceAll('-', '+').replaceAll('_', '/')))); } catch { return undefined; }
}
/** Gives a layout fresh names, so that it can stand beside the ones already there. */
export function renamed({ root, content }: Space, mark: string): Space {
  const pane = new Map(stacksOf(root).flatMap((s) => s.panes).map((p, i) => [p.id, `${mark}-${i}`]));
  let n = 0;
  const go = (x: Node): Node => ('parts' in x ? { ...x, id: `${mark}-x${n++}`, parts: x.parts.map((p) => ({ ...p, node: go(p.node) })) } : { ...x, id: `${mark}-s${n++}`, panes: x.panes.map((p) => ({ ...p, id: pane.get(p.id)! })) });
  return { root: go(root), content: Object.fromEntries(Object.entries(content).flatMap(([id, c]) => { const to = pane.get(id); return to ? [[to, c]] : []; })) };
}
