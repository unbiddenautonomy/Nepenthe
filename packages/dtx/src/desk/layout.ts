/**
 * How panes share the desk. A layout is a tree of splits with stacks of tabs at its ends. Nothing here changes a tree: every
 * move gives a new one, so undo is a list of old ones.
 */
export type Group = 0 | 1 | 2 | 3 | 4;
/** `link` is the group whose name the pane follows. 0 follows nobody. */
export interface PaneAt { id: string; kind: string; link: Group }
export interface Stack { id: string; panes: PaneAt[]; /** The tab in front. */ at: number }
/** `size` is pixels when `px` is set, and otherwise a share of what those leave. */
export interface Part { node: Node; size: number; px?: true }
export interface Split { id: string; way: 'row' | 'column'; parts: Part[] }
export type Node = Stack | Split;
export type Zone = 'middle' | 'left' | 'right' | 'top' | 'bottom';
export type Way = 'left' | 'right' | 'up' | 'down';

export interface Box { x: number; y: number; w: number; h: number }
export interface Least { w: number; h: number }
export interface Seam { split: string; index: number; way: Split['way']; box: Box }
export interface Placed { stacks: { stack: Stack; box: Box }[]; seams: Seam[] }

export const isSplit = (n: Node): n is Split => 'parts' in n;
export const stacksOf = (n: Node | undefined): Stack[] => (!n ? [] : isSplit(n) ? n.parts.flatMap((p) => stacksOf(p.node)) : [n]);
export const panesOf = (n: Node | undefined): PaneAt[] => stacksOf(n).flatMap((s) => s.panes);
export const stackWith = (n: Node | undefined, pane: string): Stack | undefined => stacksOf(n).find((s) => s.panes.some((p) => p.id === pane));

/** Every node of the tree, given to `f` from the leaves up. A node that `f` gives nothing for goes, and a split of one is that one. */
function rebuild(n: Node, f: (n: Node) => Node | undefined): Node | undefined {
  if (!isSplit(n)) return f(n);
  const parts = n.parts.flatMap((p) => { const node = rebuild(p.node, f); return node ? [node === p.node ? p : { ...p, node }] : []; });
  if (parts.length < 2) return parts[0] && f(parts[0].node);
  // A split inside another that runs the same way is one split.
  const flat = parts.flatMap((p) => (isSplit(p.node) && p.node.way === n.way ? spread(p, p.node) : [p]));
  return f(flat.length === n.parts.length && flat.every((p, i) => p === n.parts[i]) ? n : { ...n, parts: flat });
}
function spread(outer: Part, inner: Split): Part[] {
  const whole = inner.parts.reduce((a, p) => a + p.size, 0);
  return inner.parts.map((p) => ({ node: p.node, size: outer.size * p.size / whole, ...(outer.px ? { px: true as const } : {}) }));
}
const onStack = (root: Node, id: string, f: (s: Stack) => Node | undefined): Node | undefined => rebuild(root, (n) => (!isSplit(n) && n.id === id ? f(n) : n));

/** Brings a pane to the front of its stack. */
export function show(root: Node, pane: string): Node {
  const s = stackWith(root, pane), at = s?.panes.findIndex((p) => p.id === pane) ?? -1;
  return !s || s.at === at ? root : onStack(root, s.id, () => ({ ...s, at }))!;
}
export const change = (root: Node, pane: string, to: Partial<Omit<PaneAt, 'id'>>): Node =>
  onStack(root, stackWith(root, pane)?.id ?? '', (s) => ({ ...s, panes: s.panes.map((p) => (p.id === pane ? { ...p, ...to } : p)) }))!;

/** Takes a pane away, and the room it leaves goes to its neighbours. Nothing is left when it was the last. */
export function close(root: Node, pane: string): Node | undefined {
  const s = stackWith(root, pane);
  if (!s) return root;
  const at = s.panes.findIndex((p) => p.id === pane), panes = s.panes.filter((p) => p.id !== pane);
  return onStack(root, s.id, () => (panes.length ? { ...s, panes, at: Math.min(s.at > at ? s.at - 1 : s.at, panes.length - 1) } : undefined));
}

const names = (n: Node | undefined): string[] => (!n ? [] : isSplit(n) ? [n.id, ...n.parts.flatMap((p) => names(p.node))] : [n.id]);
/** A name no other node of the tree has. */
function free(root: Node | undefined, name: string): string {
  const taken = new Set(names(root));
  let n = 1;
  while (taken.has(`${name}-${n}`)) n++;
  return `${name}-${n}`;
}

/** Puts a pane on a stack as a tab, or beside it on one of its four sides, where it takes `room` pixels, or half when that is not said. */
export function add(root: Node | undefined, pane: PaneAt, stack: string, zone: Zone = 'middle', index?: number, room?: number): Node {
  const alone: Stack = { id: free(root, 's'), panes: [pane], at: 0 }, split = free(root, 'x');
  if (!root || !stacksOf(root).some((s) => s.id === stack)) return root ? { id: split, way: 'row', parts: [{ node: root, size: 2 }, { node: alone, size: 1 }] } : alone;
  if (zone === 'middle') return onStack(root, stack, (s) => { const at = Math.min(index ?? s.panes.length, s.panes.length); return { ...s, panes: [...s.panes.slice(0, at), pane, ...s.panes.slice(at)], at }; })!;
  const way = zone === 'left' || zone === 'right' ? 'row' : 'column', first = zone === 'left' || zone === 'top';
  const halve = (p: Part): Part[] => {
    const half = p.size / 2, a: Part = { ...p, size: room === undefined ? half : p.px ? p.size - room : p.size }, b: Part = room === undefined ? { ...p, node: alone, size: half } : { node: alone, size: room, px: true };
    return first ? [b, a] : [a, b];
  };
  const within = (n: Node): Node => {
    if (!isSplit(n)) return n.id === stack ? { id: split, way, parts: halve({ node: n, size: 1 }) } : n;
    if (n.way === way && n.parts.some((p) => !isSplit(p.node) && p.node.id === stack)) return { ...n, parts: n.parts.flatMap((p) => (!isSplit(p.node) && p.node.id === stack ? halve(p) : [p])) };
    return { ...n, parts: n.parts.map((p) => { const node = within(p.node); return node === p.node ? p : { ...p, node }; }) };
  };
  return within(root);
}

/** Stands a pane along the right edge of the desk, for one that is opened beside everything else. */
export function dock(root: Node | undefined, pane: PaneAt, px: number): Node {
  const alone: Stack = { id: free(root, 's'), panes: [pane], at: 0 }, part: Part = { node: alone, size: px, px: true };
  if (!root) return alone;
  return isSplit(root) && root.way === 'row' ? { ...root, parts: [...root.parts, part] } : { id: free(root, 'x'), way: 'row', parts: [{ node: root, size: 1 }, part] };
}

/** Gives the parts that hold a stack at least this many pixels, where they are set in pixels. */
export function grow(root: Node, stack: string, way: Split['way'], to: number): Node {
  if (!isSplit(root)) return root;
  const parts = root.parts.map((p) => { const node = grow(p.node, stack, way, to), wants = root.way === way && p.px && p.size < to && stacksOf(p.node).some((s) => s.id === stack); return node === p.node && !wants ? p : { ...p, node, ...(wants ? { size: to } : {}) }; });
  return parts.every((p, i) => p === root.parts[i]) ? root : { ...root, parts };
}

/** Lifts a pane and puts it down somewhere else. */
export function move(root: Node, pane: string, stack: string, zone: Zone, index?: number, room?: number): Node {
  const from = stackWith(root, pane), it = from?.panes.find((p) => p.id === pane);
  if (!from || !it || (from.id === stack && from.panes.length === 1)) return root;
  const was = from.panes.indexOf(it), rest = close(root, pane)!;
  return add(rest, it, stack, zone, index !== undefined && from.id === stack && was < index ? index - 1 : index, room);
}

/** The gap between two panes, which is also what a mouse takes hold of. */
export const GAP = 3;

/** The least room a node can live in. */
function leastOf(n: Node, of: (pane: PaneAt) => Least): Least {
  const parts = isSplit(n) ? n.parts.map((p) => leastOf(p.node, of)) : n.panes.map(of), gaps = isSplit(n) ? GAP * (parts.length - 1) : 0;
  const most = (k: 'w' | 'h') => Math.max(...parts.map((p) => p[k])), sum = (k: 'w' | 'h') => parts.reduce((a, p) => a + p[k], gaps);
  return { w: isSplit(n) && n.way === 'row' ? sum('w') : most('w'), h: isSplit(n) && n.way === 'column' ? sum('h') : most('h') };
}

/** Shares a length between parts. Those set in pixels keep them for as long as the rest have their least. */
function share(parts: readonly Part[], least: readonly number[], room: number): number[] {
  const held = parts.some((p) => !p.px), px = (i: number) => held && !!parts[i]!.px, out = parts.map((p, i) => (px(i) ? Math.max(p.size, least[i]!) : 0));
  const total = (x: readonly number[]) => x.reduce((a, b) => a + b, 0), others = total(least.filter((_, i) => !px(i)));
  const over = total(out) + others - room, spare = parts.map((_, i) => (px(i) ? out[i]! - least[i]! : 0)), all = total(spare);
  if (over > 0 && all > 0) spare.forEach((s, i) => { out[i]! -= s * Math.min(1, over / all); });
  // Shares are dealt again whenever one of them is raised to its least.
  const open = new Set(parts.flatMap((_, i) => (px(i) ? [] : [i])));
  for (let left = room - total(out); open.size;) {
    const weight = [...open].reduce((a, i) => a + parts[i]!.size, 0), short = [...open].filter((i) => left * parts[i]!.size / weight < least[i]!);
    for (const i of short.length ? short : open) out[i] = short.length ? least[i]! : left * parts[i]!.size / weight;
    if (!short.length) break;
    for (const i of short) { open.delete(i); left -= least[i]!; }
  }
  const scale = room / total(out);
  return Math.abs(scale - 1) < 1e-9 ? out : out.map((n) => n * scale);
}

/** Where everything goes, in whole pixels. */
export function place(root: Node | undefined, box: Box, least: (pane: PaneAt) => Least): Placed {
  const out: Placed = { stacks: [], seams: [] };
  const put = (n: Node, b: Box): void => {
    if (!isSplit(n)) { out.stacks.push({ stack: n, box: b }); return; }
    const row = n.way === 'row', sizes = share(n.parts, n.parts.map((p) => leastOf(p.node, least)[row ? 'w' : 'h']), (row ? b.w : b.h) - GAP * (n.parts.length - 1));
    let from = row ? b.x : b.y, sum = from;
    n.parts.forEach((p, i) => {
      sum += sizes[i]!;
      const to = Math.round(sum), size = to - from;
      put(p.node, row ? { ...b, x: from, w: size } : { ...b, y: from, h: size });
      if (i < n.parts.length - 1) out.seams.push({ split: n.id, index: i, way: n.way, box: row ? { ...b, x: to, w: GAP } : { ...b, y: to, h: GAP } });
      sum += GAP;
      from = to + GAP;
    });
  };
  if (root) put(root, box);
  return out;
}

/** Moves the seam after a part by some pixels, as far as both sides can go. */
export function resize(root: Node, box: Box, least: (pane: PaneAt) => Least, split: string, index: number, by: number): Node {
  const spans = new Map<Node, Box>();
  const measure = (n: Node, b: Box): void => {
    spans.set(n, b);
    if (!isSplit(n)) return;
    const row = n.way === 'row', sizes = share(n.parts, n.parts.map((p) => leastOf(p.node, least)[row ? 'w' : 'h']), (row ? b.w : b.h) - GAP * (n.parts.length - 1));
    let from = row ? b.x : b.y;
    n.parts.forEach((p, i) => { measure(p.node, row ? { ...b, x: from, w: sizes[i]! } : { ...b, y: from, h: sizes[i]! }); from += sizes[i]! + GAP; });
  };
  measure(root, box);
  return rebuild(root, (n) => {
    if (!isSplit(n) || n.id !== split) return n;
    const k = n.way === 'row' ? 'w' : 'h', now = n.parts.map((p) => spans.get(p.node)?.[k] ?? 1), low = n.parts.map((p) => leastOf(p.node, least)[k]), a = index, b = index + 1;
    const step = Math.max(Math.min(0, low[a]! - now[a]!), Math.min(Math.max(0, now[b]! - low[b]!), by));
    return { ...n, parts: n.parts.map((p, i) => ({ ...p, size: now[i]! + (i === a ? step : i === b ? -step : 0) })) };
  })!;
}

/** The stack next to this one on a side, and of several the one that shares the longest edge with it. */
export function beside(placed: Placed, stack: string, way: Way): string | undefined {
  const me = placed.stacks.find((s) => s.stack.id === stack)?.box;
  if (!me) return undefined;
  const across = way === 'left' || way === 'right', shared = (b: Box) => (across ? Math.min(me.y + me.h, b.y + b.h) - Math.max(me.y, b.y) : Math.min(me.x + me.w, b.x + b.w) - Math.max(me.x, b.x));
  const far = (b: Box) => ({ left: me.x - b.x - b.w, right: b.x - me.x - me.w, up: me.y - b.y - b.h, down: b.y - me.y - me.h })[way];
  return placed.stacks.filter(({ box }) => shared(box) > 0 && far(box) >= 0).sort((a, b) => far(a.box) - far(b.box) || shared(b.box) - shared(a.box))[0]?.stack.id;
}

export type Size = 'phone' | 'tablet' | 'laptop';
/** A phone on its side is wide, and gives itself away by how low it is. */
export const sizeOf = (width: number, height = Infinity): Size => (width < 600 || (width < 1000 && height < 500) ? 'phone' : width < 1100 ? 'tablet' : 'laptop');
/**
 * The same layout for a tablet: the main pane, what needs as much room above it, and one side column with everything else as
 * its tabs. It changes nothing of what is saved. A phone has a desk of its own, in `src/pocket`.
 */
export function fit(root: Node | undefined, size: Size, isMain: (p: PaneAt) => boolean, front?: string, isWide: (p: PaneAt) => boolean = () => false): Node | undefined {
  const all = panesOf(root);
  if (!root || size !== 'tablet' || all.length < 2) return root;
  const stack = (id: string, panes: PaneAt[]): Stack => ({ id, panes, at: Math.max(0, panes.findIndex((p) => p.id === front)) });
  const main = all.filter(isMain), wide = all.filter((p) => !isMain(p) && isWide(p)), side = all.filter((p) => !isMain(p) && !isWide(p));
  if (!(main.length + wide.length) || !side.length) return stack('fit', all);
  const most: Node = !wide.length ? stack('fit-main', main) : !main.length ? stack('fit-wide', wide) : { id: 'fit-most', way: 'column', parts: [{ node: stack('fit-wide', wide), size: 1 }, { node: stack('fit-main', main), size: 1 }] };
  return { id: 'fit', way: 'row', parts: [{ node: most, size: 1 }, { node: stack('fit-side', side), size: 300, px: true }] };
}
