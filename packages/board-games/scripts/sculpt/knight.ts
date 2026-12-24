/** The knight, carved. It looks along +x here and is turned to face its opponent when it is written out. */
import { beside, both, carve, clamp, cone, egg, join, smooth, through, type P2, type P3, type Solid } from './sdf.ts';

const chain = (points: [number, number, number][], squash: number, soft: number): Solid => {
  const parts = points.slice(1).map((b, i) => { const a = points[i]!; return cone([a[0], a[1], 0], a[2], [b[0], b[1], 0], b[2]); });
  return (x, y, z) => { let d = Infinity; for (const p of parts) d = d === Infinity ? p(x, y, z * squash) : join(d, p(x, y, z * squash), soft); return d; };
};
const neck = chain([[-0.01, 0.27, 0.222], [-0.075, 0.45, 0.192], [-0.105, 0.64, 0.166], [-0.07, 0.82, 0.14], [-0.005, 0.93, 0.108]], 1.2, 0.1);
const chest = egg([0.085, 0.36, 0], [0.15, 0.17, 0.145], 0.3);
const skull = chain([[0.01, 0.94, 0.108], [0.11, 0.86, 0.098], [0.215, 0.74, 0.07]], 1.14, 0.05);
const muzzle = egg([0.268, 0.684, 0], [0.084, 0.066, 0.06], -0.78);
const chin = egg([0.215, 0.645, 0], [0.052, 0.036, 0.038], -0.5);
const cheek = egg([0.065, 0.8, 0.045], [0.1, 0.11, 0.064], -0.5);
/** An ear is a leaf: a rounded blade, scooped out in front. */
const root = cone([-0.02, 0.98, 0.046], 0.042, [-0.012, 1.045, 0.06], 0.04), blade = cone([-0.012, 1.045, 0.06], 0.04, [0.004, 1.145, 0.066], 0.006), scoop = egg([0.034, 1.06, 0.07], [0.032, 0.066, 0.024], -0.12);
const ear: Solid = (x, y, z) => carve(both(join(root(x, y, z), blade(x, y, z), 0.02), Math.abs(x + 0.014 - (y - 1) * 0.1) - 0.031, 0.02), scoop(x, y, z), 0.008);
const brow = cone([0.07, 0.955, 0.064], 0.026, [0.15, 0.898, 0.058], 0.016), socket = egg([0.12, 0.888, 0.092], [0.042, 0.025, 0.03], -0.72), ball = egg([0.118, 0.888, 0.066], [0.029, 0.021, 0.022], -0.72), lid = cone([0.09, 0.892, 0.079], 0.008, [0.145, 0.856, 0.073], 0.006);

const crest = beside(through([[0.085, 0.985], [0.03, 1.03], [-0.05, 1.03], [-0.15, 0.965], [-0.235, 0.85], [-0.28, 0.7], [-0.285, 0.54], [-0.255, 0.4], [-0.225, 0.28]] as P2[]));
type Stroke = { line: ReturnType<typeof beside>; wide: number; deep: number; taper?: boolean };
const stroke = (points: P2[], wide: number, deep: number, taper = true): Stroke => ({ line: beside(through(points)), wide, deep, taper });
/** Lines drawn on both sides of the head: positive is raised, negative is cut in. */
const STROKES: Stroke[] = [
  // mouth, edge of the jaw, cheekbone, vein down the face, throat, shoulder
  stroke([[0.312, 0.642], [0.262, 0.664], [0.212, 0.697], [0.182, 0.73]], 0.014, -0.016),
  stroke([[0.035, 0.915], [-0.03, 0.83], [-0.012, 0.735], [0.06, 0.69], [0.13, 0.705]], 0.024, -0.015),
  stroke([[0.12, 0.85], [0.18, 0.79], [0.225, 0.75]], 0.024, 0.01),
  stroke([[0.0, 0.66], [0.045, 0.54], [0.12, 0.44], [0.16, 0.36]], 0.05, -0.011),
  stroke([[-0.09, 0.62], [-0.02, 0.5], [0.0, 0.38], [-0.02, 0.29]], 0.06, -0.009),
];
export const knight: Solid = (x, y, z0) => {
  const z = Math.abs(z0);
  let d = join(neck(x, y, z), chest(x, y, z), 0.09);
  let h = join(skull(x, y, z), muzzle(x, y, z), 0.05); h = join(h, chin(x, y, z), 0.03); h = join(h, cheek(x, y, z), 0.05);
  d = join(d, h, 0.045);
  // The mane: a raised band along the crest, cut into locks that sweep back and down.
  const c = crest(x, y, 0.3);
  if (c.off < 0.3) {
    // Eight locks, each a bundle of strands that thins to a point at the tip.
    const phase = c.along * 8.2 - c.off * 9 + 0.3 * Math.sin(c.off * 22 + c.along * 9) + 0.2, lock = phase - Math.floor(phase), tip = lock < 0.72 ? lock / 0.72 : (1 - lock) / 0.28;
    const reach = 0.125 + 0.05 * tip - 0.055 * smooth(0.16, 0, c.along), on = smooth(reach, reach - 0.022, c.off) * smooth(0, 0.05, c.along);
    const swell = Math.sqrt(Math.max(0, 1 - (2 * lock - 1) ** 2)), strands = Math.abs(Math.sin(phase * Math.PI * 4));
    d -= on * (0.004 + (0.022 * swell + 0.0045 * strands * swell) * (0.6 + 0.4 * smooth(0.15, 0.4, c.along)));
  }
  d = join(d, brow(x, y, z), 0.02); d = carve(d, socket(x, y, z), 0.015); d = join(d, ball(x, y, z), 0.005); d = join(d, lid(x, y, z), 0.014);
  for (const s of STROKES) { const q = s.line(x, y, s.wide); if (q.off < s.wide) { const k = 1 - (q.off / s.wide) ** 2; d -= s.deep * k * k * (s.taper ? smooth(0, 0.12, q.along) * smooth(1, 0.7, q.along) + (s.deep < 0 ? 0.25 * smooth(0.12, 0, q.along) : 0) : 1); } }
  const nostril = Math.hypot((x - 0.304) * 0.8 + (y - 0.704) * 0.6, ((y - 0.704) * 0.8 - (x - 0.304) * 0.6) * 1.6);
  d += 0.016 * smooth(0.02, 0.006, nostril) * smooth(0.012, 0.03, z) - 0.006 * smooth(0.036, 0.024, nostril) * smooth(0.012, 0.026, nostril);
  d = join(d, ear(x, y, z), 0.018);
  return both(d, 0.2 - y, 0.01);
};
void clamp;
export const KNIGHT_BOX: [P3, P3] = [[-0.36, 0.19, -0.26], [0.36, 1.17, 0.26]];
