/**
 * Everything but the knight: outlines for a lathe, in the proportions of a tournament set, and the parts a lathe
 * cannot make. One square is 1 unit and the base sits at height 0. A new stretch of outline starts a crisp edge.
 */
import { both, carve, few, join, outline, smooth, type P2, type P3, type Solid } from './sdf.ts';

export type Run = P2[];
const N = 24;
const line = (...p: P2[]): Run => p;
const arc = (x: number, y: number, r: number, from: number, to: number, ry = r): Run => Array.from({ length: N + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / N) * Math.PI) / 180; return [Math.max(0, x + Math.cos(a) * r), y + Math.sin(a) * ry]; });
const bend = (a: P2, b: P2, c: P2, d: P2): Run => Array.from({ length: N + 1 }, (_, i) => { const t = i / N, s = 1 - t, k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const; return [k[0] * a[0] + k[1] * b[0] + k[2] * c[0] + k[3] * d[0], k[0] * a[1] + k[1] * b[1] + k[2] * c[1] + k[3] * d[1]]; });

/** The foot: a low plinth, a full cushion and a bead, then the sweep up to a slim neck. */
const foot = (R: number, neck: number, top: number, waist = 0.6): Run[] => {
  const b = R - 0.122, up = 0.262;
  return [
    line([0, 0], [R - 0.014, 0]), arc(R - 0.014, 0.014, 0.014, -90, 0), line([R, 0.014], [R, 0.058]), arc(R - 0.014, 0.058, 0.014, 0, 90), line([R - 0.014, 0.072], [R - 0.032, 0.072]),
    line([R - 0.032, 0.072], [R - 0.034, 0.084]), bend([R - 0.034, 0.084], [R - 0.024, 0.128], [R - 0.05, 0.182], [b + 0.006, 0.205]),
    line([b + 0.006, 0.205], [b + 0.002, 0.216]), arc(b, 0.233, 0.017, -85, 95), line([b, 0.25], [b - 0.02, 0.254]), line([b - 0.02, 0.254], [b - 0.022, up]),
    bend([b - 0.022, up], [b - 0.075, up + 0.055], [neck + 0.004, up + (top - up) * waist * 0.55], [neck, top]),
  ];
};
/** Collar: a fine bead, a broad thin plate and a smaller one on top. */
const collar = (y: number, neck: number, wide: number, over: number): Run[] => [
  bend([neck, y], [neck + 0.004, y + 0.014], [neck + 0.018, y + 0.02], [neck + 0.03, y + 0.022]), arc(neck + 0.028, y + 0.034, 0.012, -80, 80), line([neck + 0.03, y + 0.046], [neck + 0.022, y + 0.05]),
  bend([neck + 0.022, y + 0.05], [wide - 0.06, y + 0.056], [wide - 0.02, y + 0.062], [wide - 0.006, y + 0.072]), arc(wide - 0.008, y + 0.082, 0.01, -70, 80), bend([wide - 0.006, y + 0.092], [wide - 0.03, y + 0.1], [over + 0.03, y + 0.1], [over + 0.026, y + 0.106]),
  arc(over + 0.022, y + 0.12, 0.014, -80, 85), line([over + 0.023, y + 0.134], [over, y + 0.14]),
];
export type Turned = { runs: Run[]; head?: { solid: Solid; low: P3; high: P3 }; height: number };

/** Spins an outline into a solid. `off` drops points it can do without, for a quicker answer. */
const revolve = (runs: Run[], off = 0): Solid => { const p = runs.flatMap((r) => (off ? few(r, off).map((i) => r[i]!) : r)), f = outline([...p, [-0.4, p.at(-1)![1]], [-0.4, p[0]![1]]]); return (x, y, z) => f(Math.hypot(x, z), y); };
export const solidOf = (t: Turned): Solid => { const a = revolve(t.runs, 0.002); return t.head ? (x, y, z) => Math.min(a(x, y, z), t.head!.solid(x, y, z)) : a; };
const ball = (y: number, r: number): Solid => (x, v, z) => Math.hypot(x, v - y, z) - r;
/** Folds space so that one notch is repeated `n` times round the piece. */
const round = (n: number, x: number, z: number) => { const a = Math.atan2(z, x), s = (Math.PI * 2) / n, f = a - Math.round(a / s) * s, r = Math.hypot(x, z); return [r * Math.cos(f), r * Math.sin(f)] as const; };
const box = (x: number, y: number, z: number, a: number, b: number, c: number, soft: number) => { const u = Math.abs(x) - a + soft, v = Math.abs(y) - b + soft, w = Math.abs(z) - c + soft; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0) - soft; };

function pawn(): Turned {
  const top = 0.45;
  return { height: 0.845, runs: [...foot(0.32, 0.088, top), bend([0.088, top], [0.09, top + 0.02], [0.12, top + 0.03], [0.166, top + 0.036]), arc(0.166, top + 0.05, 0.014, -90, 90), bend([0.166, top + 0.064], [0.13, top + 0.072], [0.088, top + 0.08], [0.0694, top + 0.1]), arc(0, 0.69, 0.156, -63.6, 90)] };
}
function bishop(): Turned {
  const y = 0.63, over = 0.085, m = y + 0.14, egg = [bend([over - 0.01, m], [0.2, m + 0.06], [0.185, m + 0.2], [0.032, m + 0.365])], mitre = revolve([line([0, m - 0.02], [over - 0.01, m - 0.02]), ...egg, line([0.032, m + 0.365], [0, m + 0.37])]);
  const co = Math.cos(0.62), si = Math.sin(0.62);
  return {
    height: m + 0.45, runs: [...foot(0.345, 0.092, y), ...collar(y, 0.092, 0.182, over), line([over, m], [0, m + 0.004])],
    head: { low: [-0.2, m - 0.012, -0.2], high: [0.2, m + 0.47, 0.2], solid: (x, v, z) => {
      const u = -x - 0.05, w = v - (m + 0.235), along = u * co + w * si, thick = -u * si + w * co;
      return both(join(carve(mitre(x, v, z), Math.max(Math.abs(thick) - 0.013, -along - 0.012), 0.008), ball(m + 0.4, 0.043)(x, v, z), 0.022), m - 0.01 - v, 0.004);
    } },
  };
}
function rook(): Turned {
  const y = 0.6, wall = revolve([line([0, y + 0.1], [0.19, y + 0.1]), bend([0.19, y + 0.1], [0.215, y + 0.125], [0.245, y + 0.14], [0.255, y + 0.18]), line([0.255, y + 0.18], [0.262, y + 0.36]), line([0.262, y + 0.36], [0, y + 0.36])]);
  return {
    height: y + 0.36, runs: [...foot(0.365, 0.162, y, 0.75), bend([0.162, y], [0.166, y + 0.03], [0.19, y + 0.044], [0.212, y + 0.05]), arc(0.21, y + 0.066, 0.016, -85, 85), line([0.212, y + 0.082], [0.19, y + 0.088]), line([0.19, y + 0.088], [0.188, y + 0.11]), line([0.188, y + 0.11], [0, y + 0.112])],
    head: { low: [-0.29, y + 0.1, -0.29], high: [0.29, y + 0.385, 0.29], solid: (x, v, z) => {
      const r = Math.hypot(x, z), [a, b] = round(6, x, z), bowl = Math.max(r - 0.178, y + 0.255 - v), gap = Math.max(Math.abs(b) - 0.037, y + 0.262 - v, 0.1 - a);
      return carve(carve(both(wall(x, v, z), v - (y + 0.36), 0.014), bowl, 0.014), gap, 0.012);
    } },
  };
}
function queen(): Turned {
  const y = 0.83, n = 0.098, m = y + 0.14, cup = revolve([line([0, m - 0.02], [n, m - 0.02]), bend([n, m], [n + 0.004, m + 0.12], [n + 0.045, m + 0.2], [0.222, m + 0.335]), line([0.222, m + 0.335], [0, m + 0.335])]);
  return {
    height: m + 0.475, runs: [...foot(0.375, 0.104, y), ...collar(y, 0.104, 0.216, n), line([n, m], [0, m + 0.004])],
    head: { low: [-0.25, m - 0.012, -0.25], high: [0.25, m + 0.5, 0.25], solid: (x, v, z) => {
      const r = Math.hypot(x, z), [a, b] = round(9, x, z), hollow = Math.hypot(r * 0.86, v - (m + 0.42)) - 0.176, notch = Math.hypot((v - (m + 0.362)) * 0.95, b) - 0.05;
      const crown = carve(carve(cup(x, v, z), hollow, 0.012), Math.max(notch, 0.1 - a), 0.014), dome = Math.hypot(r * 0.9, (v - (m + 0.245)) * 0.94) - 0.135;
      return both(join(join(crown, dome, 0.02), ball(m + 0.425, 0.047)(x, v, z), 0.022), m - 0.01 - v, 0.004);
    } },
  };
}
function king(): Turned {
  const y = 0.93, n = 0.106, m = y + 0.14, top = m + 0.31;
  return {
    height: top + 0.33, runs: [...foot(0.392, 0.112, y), ...collar(y, 0.112, 0.23, n),
      bend([n, m], [n + 0.004, m + 0.11], [n + 0.05, m + 0.2], [0.212, top - 0.02]), arc(0.2, top - 0.008, 0.016, -45, 95), line([0.198, top + 0.008], [0.182, top + 0.012]), bend([0.182, top + 0.012], [0.165, top + 0.062], [0.09, top + 0.082], [0.05, top + 0.092]), line([0.05, top + 0.092], [0, top + 0.094])],
    head: { low: [-0.13, top + 0.07, -0.08], high: [0.13, top + 0.36, 0.08], solid: (x, v, z) => {
      // A cross that widens towards its ends, on a small neck.
      const c = top + 0.222, u = Math.abs(x), w = v - c, flare = (d: number) => 0.021 + 0.026 * smooth(0.0, 0.1, d) , post = box(x, w, z, flare(Math.abs(w)), 0.105, 0.029, 0.009), arm = box(u, w, z, 0.092, flare(u), 0.029, 0.009);
      return both(join(join(post, arm, 0.012), Math.hypot(x, (v - (top + 0.1)) * 1.3, z) - 0.055, 0.012), top + 0.08 - v, 0.004);
    } },
  };
}
/** A flat piece: a rolled rim, two fine grooves and a shallow dish. `y` is where it starts. */
const disc = (R: number, y: number, h: number, closed = true): Run[] => {
  const t = y + h, groove = (r: number, w: number): Run => bend([r, t - 0.012], [r - 0.004, t - 0.024], [r - w + 0.004, t - 0.024], [r - w, t - 0.012]);
  return [
    ...(closed ? [line([0, y], [R - 0.03, y])] : []), arc(R - 0.024, y + 0.024, 0.024, -90, 0), line([R, y + 0.024], [R, t - 0.03]), arc(R - 0.03, t - 0.03, 0.03, 0, 90), bend([R - 0.03, t], [R - 0.05, t], [R - 0.056, t - 0.004], [R - 0.062, t - 0.012]),
    groove(R - 0.062, 0.022), line([R - 0.084, t - 0.012], [R - 0.13, t - 0.012]), groove(R - 0.13, 0.018),
    bend([R - 0.148, t - 0.012], [R - 0.19, t - 0.012], [R - 0.2, t - 0.04], [R - 0.25, t - 0.042]), line([R - 0.25, t - 0.042], [0, t - 0.044]),
  ];
};
/** A small circlet of eight points, each with a bead, that marks a crowned checker. */
const circlet = (y: number): Solid => (x, v, z) => {
  const r = Math.hypot(x, z), [a, b] = round(8, x, z), lean = 0.185 + (v - y) * 0.16, top = y + 0.12 - 0.052 * (1 - Math.cos(Math.min(1, Math.abs(b) / 0.074) * Math.PI)) * 0.5;
  const band = both(both(Math.abs(r - lean) - 0.013, v - top, 0.006), y - 0.03 - v, 0.004), bead = Math.hypot(a - lean - 0.02, v - y - 0.128, b) - 0.021, hem = Math.hypot(r - lean, (v - y - 0.004)) - 0.02;
  return join(join(band, bead, 0.008), hem, 0.006) * 0.8;
};
/** The bead above the foot, a hair larger, so that a theme may show it in metal. */
const band = (R: number): Run[] => [arc(R - 0.122, 0.233, 0.0195, -80, 88)];
/** The same for a flat piece: a ring laid into its outer groove. */
const inlay = (R: number, y: number, h: number): Run[] => [arc(R - 0.073, y + h - 0.018, 0.0125, 0, 180, 0.009)];
export type Piece = Turned & { trim?: { runs?: Run[]; solid?: Turned['head'] }; flutes?: number };
const H = 0.17;
export const PIECES: Record<'pawn' | 'rook' | 'bishop' | 'queen' | 'king' | 'man' | 'crown' | 'checker', Piece> & { foot: Turned } = {
  pawn: { ...pawn(), trim: { runs: band(0.32) } }, rook: { ...rook(), trim: { runs: band(0.365) } }, bishop: { ...bishop(), trim: { runs: band(0.345) } }, queen: { ...queen(), trim: { runs: band(0.375) } }, king: { ...king(), trim: { runs: band(0.392) } },
  man: { height: H, runs: disc(0.375, 0, H), flutes: 48, trim: { runs: inlay(0.375, 0, H) } },
  crown: { height: 0.49, runs: [...disc(0.375, 0, H).slice(0, 4), line([0.345, H], [0.33, H - 0.004]), ...disc(0.375, H, H).slice(1)], flutes: 48, trim: { solid: { solid: circlet(2 * H - 0.03), low: [-0.24, 2 * H - 0.07, -0.24], high: [0.24, 2 * H + 0.14, 0.24] } } },
  checker: { height: H, runs: disc(0.392, 0, H), trim: { runs: inlay(0.392, 0, H) } },
  /** What the knight stands on. */
  foot: { height: 0.27, runs: [...foot(0.36, 0.2, 0.3).slice(0, -1), line([0.22, 0.262], [0, 0.268])] },
};
export const KNIGHT_TRIM = { runs: band(0.36) };
