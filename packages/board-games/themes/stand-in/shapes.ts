/**
 * The plain pieces every theme falls back to, as outlines. The 3D board turns them on a lathe and the flat board
 * draws the same outline from the side, so one shape serves both. One square is 1 unit; the base sits at height 0.
 */
export type Point = [across: number, up: number];
/** One smooth stretch of an outline. A new stretch starts a crisp edge. */
export type Run = Point[];
export type Shape = {
  turned: Run[];
  height: number;
  /** The contrasting ring round the base. */
  ring: Run[];
  /** Parts a lathe cannot make. */
  blocks?: { at: [number, number, number]; size: [number, number, number] }[];
  balls?: { at: [number, number, number]; size: number }[];
  teeth?: { inner: number; outer: number; from: number; to: number; count: number };
  /** A flat cut-out with this outline, standing on the base. Used by the knight. */
  cut?: string;
};

const line = (...p: Point[]): Run => p;
const arc = (x: number, y: number, r: number, from: number, to: number, n = 10, ry = r): Run => Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [Math.max(0, x + Math.cos(a) * r), y + Math.sin(a) * ry]; });
const bend = (a: Point, b: Point, c: Point, d: Point, n = 10): Run => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, s = 1 - t, k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [k[0]! * a[0] + k[1]! * b[0] + k[2]! * c[0] + k[3]! * d[0], k[0]! * a[1] + k[1]! * b[1] + k[2]! * c[1] + k[3]! * d[1]];
});

const RING = (r: number): Run[] => [line([0, 0], [r - 0.012, 0]), arc(r - 0.012, 0.03, 0.03, -90, 90, 8), line([r - 0.012, 0.06], [r - 0.05, 0.06])];
/** The foot all standing pieces share, up to a neck of the given width and height. */
const foot = (r: number, neck: number, up: number): Run[] => [
  bend([r - 0.03, 0.06], [r - 0.005, 0.1], [r - 0.015, 0.15], [r - 0.075, 0.17], 8),
  line([r - 0.075, 0.17], [r - 0.085, 0.19]),
  arc(r - 0.1, 0.205, 0.022, -50, 90, 6),
  line([r - 0.1, 0.227], [r - 0.11, 0.227]),
  bend([r - 0.11, 0.227], [r - 0.2, 0.26], [neck + 0.02, 0.34], [neck, up], 14),
];
const collar = (r: number, y: number, inner: number): Run[] => [line([inner, y - 0.035], [r - 0.03, y - 0.022]), arc(r - 0.03, y, 0.022, -90, 90, 8), line([r - 0.03, y + 0.022], [inner, y + 0.04])];
const disc = (h: number): Run[] => [
  bend([0.352, 0.05], [0.37, 0.06], [0.37, h - 0.03], [0.345, h], 8),
  bend([0.345, h], [0.33, h + 0.008], [0.3, h + 0.006], [0.285, h - 0.012], 6),
  line([0.285, h - 0.012], [0.255, h - 0.012]),
  bend([0.255, h - 0.012], [0.24, h + 0.004], [0.2, h + 0.004], [0.185, h - 0.012], 6),
  line([0.185, h - 0.012], [0.15, h - 0.012]),
  bend([0.15, h - 0.012], [0.12, h + 0.002], [0.05, h + 0.004], [0, h + 0.004], 6),
];

export const SHAPES: Record<'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn' | 'man' | 'crown' | 'checker', Shape> = {
  pawn: { height: 0.8, ring: RING(0.33), turned: [...foot(0.33, 0.095, 0.44), ...collar(0.18, 0.475, 0.09), arc(0, 0.645, 0.155, -62, 90, 16)] },
  rook: {
    height: 0.94, ring: RING(0.37),
    turned: [...foot(0.37, 0.17, 0.56), bend([0.17, 0.56], [0.17, 0.62], [0.255, 0.62], [0.262, 0.68], 8), line([0.262, 0.68], [0.262, 0.83]), line([0.262, 0.83], [0.178, 0.83]), line([0.178, 0.83], [0.178, 0.77]), line([0.178, 0.77], [0, 0.77])],
    teeth: { inner: 0.178, outer: 0.262, from: 0.829, to: 0.94, count: 6 },
  },
  bishop: {
    height: 1.19, ring: RING(0.35),
    turned: [...foot(0.35, 0.095, 0.62), ...collar(0.2, 0.66, 0.09), ...collar(0.15, 0.715, 0.08), bend([0.08, 0.745], [0.2, 0.79], [0.2, 0.93], [0.035, 1.1], 18)],
    balls: [{ at: [0, 1.135, 0], size: 0.05 }],
  },
  knight: {
    height: 1.08, ring: RING(0.36),
    turned: [...foot(0.36, 0.24, 0.25).slice(0, 3), line([0.25, 0.227], [0, 0.235])],
    cut: 'M.215 .22C.235 .37 .175 .45 .09 .53C.13 .52 .185 .52 .215 .545C.255 .54 .3 .565 .305 .61C.31 .655 .295 .69 .255 .725C.2 .79 .175 .86 .125 .92C.12 .98 .105 1.03 .07 1.08C.045 1.045 .015 1.005 -.005 .965C-.13 .945 -.215 .86 -.25 .73C-.285 .58 -.235 .43 -.235 .22Z',
  },
  queen: {
    height: 1.4, ring: RING(0.38),
    turned: [...foot(0.38, 0.105, 0.8), ...collar(0.215, 0.845, 0.1), ...collar(0.165, 0.905, 0.1), bend([0.105, 0.94], [0.115, 1.06], [0.16, 1.14], [0.235, 1.23], 12), arc(0.222, 1.243, 0.018, -45, 100, 6), bend([0.219, 1.261], [0.18, 1.2], [0.15, 1.22], [0.12, 1.265], 8), bend([0.12, 1.265], [0.09, 1.3], [0.05, 1.31], [0, 1.315], 6)],
    balls: [{ at: [0, 1.345, 0], size: 0.055 }, ...Array.from({ length: 8 }, (_, i) => ({ at: [Math.cos((i * Math.PI) / 4) * 0.221, 1.268, Math.sin((i * Math.PI) / 4) * 0.221] as [number, number, number], size: 0.033 }))],
  },
  king: {
    height: 1.58, ring: RING(0.39),
    turned: [...foot(0.39, 0.115, 0.88), ...collar(0.225, 0.93, 0.11), ...collar(0.175, 0.99, 0.11), bend([0.115, 1.025], [0.125, 1.12], [0.17, 1.19], [0.225, 1.26], 12), arc(0.21, 1.275, 0.02, -45, 95, 6), bend([0.208, 1.295], [0.16, 1.34], [0.08, 1.36], [0.045, 1.375], 8), line([0.045, 1.375], [0, 1.38])],
    blocks: [{ at: [0, 1.475, 0], size: [0.062, 0.21, 0.062] }, { at: [0, 1.49, 0], size: [0.175, 0.06, 0.06] }],
  },
  man: { height: 0.17, ring: RING(0.375), turned: disc(0.165) },
  // A crowned man is a taller man; its metal ring is added by the board, in the theme's crown material.
  crown: { height: 0.33, ring: RING(0.375), turned: [bend([0.352, 0.05], [0.372, 0.06], [0.372, 0.12], [0.34, 0.145], 8), line([0.34, 0.145], [0.335, 0.165]), bend([0.335, 0.165], [0.375, 0.18], [0.372, 0.27], [0.345, 0.3], 8), ...disc(0.3).slice(1)] },
  checker: { height: 0.17, ring: RING(0.385), turned: disc(0.165) },
};

/** The side view of a piece as an SVG path, with heights drawn shorter so a king fits its square. `up` runs downwards. */
export function sideView(name: keyof typeof SHAPES, squash = 0.6): { body: string; ring: string; bare: string } {
  const s = SHAPES[name], n = (v: number) => (Math.round(v * 1000) / 10).toString(), at = ([x, y]: Point) => `${n(x)} ${n(-y * squash)}`;
  const solid = (runs: Run[]) => { const p = runs.flat(); return `M${p.map(at).join('L')}L${p.toReversed().map(([x, y]) => at([-x, y])).join('L')}Z`; };
  let body = solid(s.turned), bare = '';
  const circle = (x: number, y: number, r: number) => `M${at([x - r, y])}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
  for (const b of s.blocks ?? []) body += `M${at([b.at[0] - b.size[0] / 2, b.at[1] - b.size[1] / 2])}H${n(b.at[0] + b.size[0] / 2)}V${n(-(b.at[1] + b.size[1] / 2) * squash)}H${n(b.at[0] - b.size[0] / 2)}Z`;
  for (const b of s.balls ?? []) if (Math.abs(b.at[2]) < 0.2) body += circle(b.at[0], b.at[1], b.size);
  if (s.teeth) { const { outer, from, to } = s.teeth; for (const x of [-outer, -0.075, outer - 0.15]) body += `M${at([x, from - 0.02])}H${n(x + 0.15)}V${n(-to * squash)}H${n(x)}Z`; }
  if (s.cut) { let i = 0; body += s.cut.replace(/-?\d*\.\d+/g, (v) => (i++ % 2 ? n(-v * squash) : n(-v))); bare = `M${at([-0.13, 0.81])}l3 -1.5`; }
  if (name === 'bishop') bare = `M${at([0.02, 0.98])}L${at([0.1, 0.87])}`;
  return { body, ring: solid(s.ring), bare };
}
