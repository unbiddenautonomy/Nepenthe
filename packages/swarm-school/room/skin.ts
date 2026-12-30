/**
 * What a creature looks like: its flesh over its bones. The simulation knows points and springs and nothing of this. A
 * skin is worked out once for a body, and every part of it is tied to a bone, so that it goes where the bone goes.
 */
import type { Frame } from '../core/body.ts';
import { SPEC } from '../core/spec.ts';
import { SKINS, type Tone } from '../zoo/skins.ts';
import { svg } from './make.ts';

type XY = readonly [number, number];
/** A place that is tied to a bone: how far along it, and how far to its left, both in lengths of the bone. */
type Tied = readonly [a: number, b: number, along: number, aside: number];
/** A piece of a limb: from one place to another, with how thick it is at each, in the world's units. */
interface Piece { from: Tied; to: Tied; thick: readonly [number, number] }
export interface Skinned {
  /** The outline of the trunk, or, for a body that nobody drew a skin for, its triangles, and how far its flesh reaches past them. */
  outline: readonly Tied[]; triangles: readonly (readonly [number, number, number])[]; plump: number;
  far: readonly Piece[]; tail: readonly Piece[]; near: readonly Piece[];
  /** Ears, horns, beaks and such. */
  parts: readonly { tone: Tone; behind: boolean; shape: readonly Tied[] }[]; eye: { at: Tied; size: number } | null;
  /** Each muscle: its two ends, the joint that it bends, and whether it belongs to the far side. */
  muscles: readonly { a: number; b: number; joint: number; far: boolean }[];
  /** Whether the body is muscle all through. */
  soft: boolean;
  /** How thick each spring is in the picture of a whole swarm, where nobody can see more than that. A muscle over a bone is left out, as 0. */
  girths: Float32Array<ArrayBuffer>;
}

const { cell } = SPEC.floor, known = new WeakMap<Frame, Skinned>();
/** How thick a limb is when nobody said it, in shares of a body length: where it leaves the trunk, at its next joints, and at its end. */
const LIMB = [0.075, 0.055, 0.036, 0.03] as const;

export function skinOf(frame: Frame): Skinned {
  const kept = known.get(frame); if (kept) return kept;
  const { points: P, springs: S, a: A, b: B, x: X, y: Y, muscle, twin, body } = frame, skin = SKINS[body.id], low = Math.min(...body.points.map((p) => p[1])), middle = body.points.reduce((n, p) => n + p[0], 0) / P, next = Array.from({ length: P }, (): number[] => []), every = [...Array(P).keys()], soft = !body.springs.some((s) => !s[2]);
  const bones = [...Array(S).keys()].filter((s) => soft || muscle[s]! < 0), triangles: [number, number, number][] = [];
  for (const s of bones) { next[A[s]!]!.push(B[s]!); next[B[s]!]!.push(A[s]!); }
  // All of them turn the same way, so that two that overlap make no hole.
  for (const p of every) for (const q of next[p]!) for (const r of next[p]!) if (p < q && q < r && next[q]!.includes(r)) triangles.push((X[q]! - X[p]!) * (Y[r]! - Y[p]!) > (X[r]! - X[p]!) * (Y[q]! - Y[p]!) ? [p, q, r] : [p, r, q]);
  const trunk = every.map((p) => triangles.some((t) => t.includes(p))), inside = (s: number) => triangles.some((t) => t.includes(A[s]!) && t.includes(B[s]!));
  /** A place on the drawing grid, tied to the bone of the trunk that is nearest to it. */
  const tie = ([gx, gy]: XY, among = bones.filter(inside)): Tied => {
    const x = (gx - middle) * cell, y = (gy - low) * cell; let best: Tied = [0, 0, 0, 0], least = Infinity;
    for (const s of among) {
      const a = A[s]!, b = B[s]!, dx = X[b]! - X[a]!, dy = Y[b]! - Y[a]!, long = dx * dx + dy * dy, along = ((x - X[a]!) * dx + (y - Y[a]!) * dy) / long, aside = ((y - Y[a]!) * dx - (x - X[a]!) * dy) / long, on = Math.max(0, Math.min(1, along)), away = Math.hypot(x - X[a]! - on * dx, y - Y[a]! - on * dy);
      if (away < least) { least = away; best = [a, b, along, aside]; }
    }
    return best;
  };
  // Limbs go out from the trunk, joint by joint. What has a twin is drawn once behind the body and once in front of it.
  const far: Piece[] = [], near: Piece[] = [], tail: Piece[] = [], deep: number[] = every.map((p) => (trunk[p] ? 0 : -1)), thick = (p: number, d: number) => (skin?.girth?.[Math.min(p, twin[p]!)] ?? (LIMB[Math.min(d, LIMB.length - 1)]! * frame.length) / cell) * cell;
  for (const queue = every.filter((p) => trunk[p]); queue.length; ) { const p = queue.shift()!; for (const q of next[p]!) if (deep[q]! < 0) {
    deep[q] = deep[p]! + 1; queue.push(q);
    const end = next[q]!.length === 1, foot = end && frame.y[q] === 0, r = thick(q, end ? 3 : deep[q]!), pieces = twin[q] === q ? tail : q > twin[q]! ? far : near, long = Math.hypot(X[q]! - X[p]!, Y[q]! - Y[p]!), root = trunk[p] ? skin?.root?.[Math.min(q, twin[q]!)] : undefined;
    pieces.push({ from: [p, q, 0, 0], to: [p, q, foot ? 1 - r / long : 1, 0], thick: [root ? root * cell : thick(p, deep[p]!), r] });
    // A paw or a hoof lies flat on the floor at rest, and turns with the bone over it.
    if (foot && skin?.foot) { const at = (x: number): Tied => { const dx = X[q]! - X[p]!, dy = Y[q]! - Y[p]!, u = X[q]! + x - X[p]!, v = r - Y[p]!; return [p, q, (u * dx + v * dy) / (long * long), (v * dx - u * dy) / (long * long)]; }; pieces.push({ from: at(0), to: at(skin.foot * cell), thick: [r, r * 0.85] }); }
  } }
  if (!triangles.length) for (const s of bones) near.push({ from: [A[s]!, B[s]!, 0, 0], to: [A[s]!, B[s]!, 1, 0], thick: [LIMB[1] * frame.length, LIMB[1] * frame.length] });
  const muscles = [...Array(S).keys()].filter((s) => muscle[s]! >= 0).map((s) => { const a = A[s]!, b = B[s]!; return { a, b, joint: soft ? -1 : next[a]!.find((p) => next[b]!.includes(p) && !trunk[p]) ?? -1, far: a > twin[a]! || b > twin[b]! }; });
  /** How high a triangle is over its longest side, so that thick lines along its sides fill it and a neck stays thin. */
  const flat = ([p, q, r]: readonly [number, number, number]) => { const side = (i: number, j: number) => Math.hypot(X[i]! - X[j]!, Y[i]! - Y[j]!); return (0.75 * Math.abs((X[q]! - X[p]!) * (Y[r]! - Y[p]!) - (X[r]! - X[p]!) * (Y[q]! - Y[p]!))) / Math.max(side(p, q), side(q, r), side(r, p)); };
  const girths = Float32Array.from({ length: S }, (_, s) => { if (soft) return LIMB[2] * frame.length; if (muscle[s]! >= 0) return 0; if (inside(s)) return Math.max(0.06 * frame.length, ...triangles.filter((t) => t.includes(A[s]!) && t.includes(B[s]!)).map(flat)); const { thick: [r, t] } = [...far, ...near, ...tail].find(({ from: [p, q] }) => (p === A[s] && q === B[s]) || (p === B[s] && q === A[s]))!; return r + t; });
  const skinned: Skinned = {
    outline: skin ? skin.outline.map((p) => tie(p)) : [], triangles, plump: skin ? 0 : (soft ? 0.028 : 0.045) * frame.length, far, near, tail, muscles, soft, girths,
    parts: (skin?.parts ?? []).map(({ tone, behind = false, shape, on }) => ({ tone, behind, shape: shape.map((p) => tie(p, on ? bones.filter((s) => (A[s] === on[0] && B[s] === on[1]) || (A[s] === on[1] && B[s] === on[0])) : undefined)) })),
    eye: skin ? { at: tie([skin.eye[0], skin.eye[1]]), size: (skin.eye[2] ?? 0.28) * cell } : null,
  };
  known.set(frame, skinned); return skinned;
}

/** Where a creature's points are, in whatever units it is drawn in, and how many of those one unit of the world is. */
export interface Pose { x(p: number): number; y(p: number): number; one: number }
const n = (v: number) => v.toFixed(1);
/** Where a tied place is now. On a screen y runs down, so left is the other way round. */
const placed = ({ x, y }: Pose, [a, b, along, aside]: Tied): XY => { const ax = x(a), ay = y(a), dx = x(b) - ax, dy = y(b) - ay; return [ax + along * dx + aside * dy, ay + along * dy - aside * dx]; };
/** A closed curve through these places. A sharp one goes straight from each to the next. */
export function curve(at: readonly XY[], sharp = false): string {
  const many = at.length, p = (i: number) => at[(i + many) % many]!; let d = `M${n(p(0)[0])} ${n(p(0)[1])}`;
  for (let i = 0; i < many; i++) { const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; d += sharp ? `L${n(c[0])} ${n(c[1])}` : `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`; }
  return `${d}Z`;
}
/** A round-ended piece that may be thicker at one end. */
function piece([ax, ay]: XY, [bx, by]: XY, r: number, s: number): string {
  const long = Math.hypot(bx - ax, by - ay), lean = Math.acos(Math.max(-1, Math.min(1, (r - s) / (long || 1)))), way = Math.atan2(by - ay, bx - ax), on = (x: number, y: number, size: number, turn: number) => `${n(x + size * Math.cos(way + turn))} ${n(y + size * Math.sin(way + turn))}`;
  if (long <= Math.abs(r - s)) { const [x, y, size] = r > s ? [ax, ay, r] : [bx, by, s]; return `M${n(x - size)} ${n(y)}a${n(size)} ${n(size)} 0 1 0 ${n(2 * size)} 0a${n(size)} ${n(size)} 0 1 0 ${n(-2 * size)} 0Z`; }
  return `M${on(ax, ay, r, lean)}A${n(r)} ${n(r)} 0 ${lean < Math.PI / 2 ? 1 : 0} 1 ${on(ax, ay, r, -lean)}L${on(bx, by, s, -lean)}A${n(s)} ${n(s)} 0 ${lean > Math.PI / 2 ? 1 : 0} 1 ${on(bx, by, s, lean)}Z`;
}

/** A creature's shapes where it is now, as paths that a canvas and a picture can both draw. */
export interface Shapes { far: string; tail: string; trunk: string; near: string; parts: readonly { tone: Tone; behind: boolean; d: string }[]; eye: { x: number; y: number; size: number } | null; muscles: readonly { d: string; far: boolean }[] }
export function shapesOf(skin: Skinned, pose: Pose): Shapes {
  const { one, x, y } = pose, limbs = (pieces: readonly Piece[]) => pieces.map(({ from, to, thick }) => piece(placed(pose, from), placed(pose, to), thick[0] * one, thick[1] * one)).join('');
  const eye = skin.eye && placed(pose, skin.eye.at);
  return {
    far: limbs(skin.far), tail: limbs(skin.tail), near: limbs(skin.near),
    trunk: skin.outline.length ? curve(skin.outline.map((t) => placed(pose, t))) : skin.triangles.map((t) => `M${t.map((p) => `${n(x(p))} ${n(y(p))}`).join('L')}Z`).join(''),
    parts: skin.parts.map(({ tone, behind, shape }) => ({ tone, behind, d: curve(shape.map((t) => placed(pose, t))) })),
    eye: eye && { x: eye[0], y: eye[1], size: skin.eye!.size * one },
    // A muscle runs along the joint that it bends, and not through the air behind it.
    muscles: skin.muscles.map(({ a, b, joint, far }) => ({ far, d: joint < 0 ? `M${n(x(a))} ${n(y(a))}L${n(x(b))} ${n(y(b))}` : `M${n(x(a))} ${n(y(a))}Q${n(1.4 * x(joint) - 0.2 * (x(a) + x(b)))} ${n(1.4 * y(joint) - 0.2 * (y(a) + y(b)))} ${n(x(b))} ${n(y(b))}` })),
  };
}
/** A body at rest, for a button: a drawing in tenths of a square, with its lowest point at 0. */
export function portrait(frame: Frame): Shapes { const { points } = frame.body, low = Math.min(...points.map((p) => p[1])); return shapesOf(skinOf(frame), { x: (p) => 10 * points[p]![0], y: (p) => 10 * (low - points[p]![1]), one: 10 / cell }); }
/** Its shapes as elements of a picture. What they are filled with is up to the style sheet. */
export function drawnAs({ far, tail, trunk, near, parts, eye }: Shapes): SVGElement[] {
  const path = (d: string, name: string) => svg('path', { d, class: name }), some = (behind: boolean) => parts.filter((p) => p.behind === behind).map((p) => path(p.d, p.tone));
  return [...some(true), path(far, 'far'), path(tail, 'body'), path(trunk, 'trunk'), ...some(false), path(near, 'near'), ...(eye ? [svg('circle', { cx: eye.x.toFixed(1), cy: eye.y.toFixed(1), r: 4 })] : [])];
}
