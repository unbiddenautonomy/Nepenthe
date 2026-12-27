/**
 * A spoon pushed from the side goes the way a car does. Pushed at its middle it slides straight, pushed near an end it
 * also turns, and the further out the push the tighter the curve. So the way to bring it to its outline is a car's:
 * the shortest path of arcs and straight lines between two places with headings, which L. E. Dubins worked out in
 * 1957. The six kinds of path and their formulas are as Shkel and Lumelsky give them in 2001.
 */
import { angleOf, PI, pointAt } from './maths.ts';

export interface Pose { x: number; y: number; angle: number }
/** Three pieces: which way each bends (1 to a growing angle, -1 to a shrinking one, 0 straight, and any share between for a wider bend) and how long it is. */
export interface Curve { bends: readonly [number, number, number]; lengths: [number, number, number]; far: number }

const TAU = 2 * PI;
const turn = (a: number) => a - TAU * Math.floor(a / TAU);
/** An arc that is a hair short of a whole turn is no arc at all. */
const arc = (a: number) => { const t = turn(a); return t > TAU - 1e-6 ? 0 : t; };
const angleOfCosine = (c: number) => angleOf(c, Math.sqrt(Math.max(0, 1 - c * c)));

/** Every kind of path between two poses that exists, with arcs of this radius. */
export function curves(a: Pose, b: Pose, radius: number): Curve[] {
  const dx = (b.x - a.x) / radius, dy = (b.y - a.y) / radius, d = Math.sqrt(dx * dx + dy * dy), line = angleOf(dx, dy);
  const alpha = turn(a.angle - line), beta = turn(b.angle - line), [ca, sa] = pointAt(alpha), [cb, sb] = pointAt(beta), cab = ca * cb + sa * sb, found: Curve[] = [];
  const add = (bends: Curve['bends'], t: number, p: number, q: number) => { const lengths: Curve['lengths'] = [t * radius, p * radius, q * radius]; found.push({ bends, lengths, far: lengths[0] + lengths[1] + lengths[2] }); };
  const lsl = 2 + d * d - 2 * cab + 2 * d * (sa - sb);
  if (lsl >= 0) { const at = angleOf(d + sa - sb, cb - ca); add([1, 0, 1], arc(at - alpha), Math.sqrt(lsl), arc(beta - at)); }
  const rsr = 2 + d * d - 2 * cab + 2 * d * (sb - sa);
  if (rsr >= 0) { const at = angleOf(d - sa + sb, ca - cb); add([-1, 0, -1], arc(alpha - at), Math.sqrt(rsr), arc(at - beta)); }
  const lsr = -2 + d * d + 2 * cab + 2 * d * (sa + sb);
  if (lsr >= 0) { const p = Math.sqrt(lsr), at = angleOf(d + sa + sb, -ca - cb) - angleOf(p, -2); add([1, 0, -1], arc(at - alpha), p, arc(at - beta)); }
  const rsl = -2 + d * d + 2 * cab - 2 * d * (sa + sb);
  if (rsl >= 0) { const p = Math.sqrt(rsl), at = angleOf(d - sa - sb, ca + cb) - angleOf(p, 2); add([-1, 0, 1], arc(alpha - at), p, arc(beta - at)); }
  const rlr = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8;
  if (Math.abs(rlr) <= 1) { const p = turn(TAU - angleOfCosine(rlr)), t = arc(alpha - angleOf(d - sa + sb, ca - cb) + p / 2); add([-1, 1, -1], t, p, arc(alpha - beta - t + p)); }
  const lrl = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8;
  if (Math.abs(lrl) <= 1) { const p = turn(TAU - angleOfCosine(lrl)), t = arc(angleOf(d + sa - sb, cb - ca) - alpha + p / 2); add([1, -1, 1], t, p, arc(beta - alpha - t + p)); }
  return found;
}

/** Where a path has got to after this much of it. Past its end it runs straight on. */
export function along(a: Pose, curve: Curve, radius: number, far: number): Pose {
  let { x, y, angle } = a, left = far;
  for (let i = 0; i < 4; i++) {
    const bend = curve.bends[i] ?? 0, go = i < 3 ? Math.min(left, curve.lengths[i]!) : left;
    if (go > 0) {
      const [c, s] = pointAt(angle);
      if (bend === 0) { x += c * go; y += s * go; } else {
        const next = angle + (bend * go) / radius, [nc, ns] = pointAt(next);
        x += (radius / bend) * (ns - s); y += (radius / bend) * (c - nc); angle = next;
      }
      left -= go;
    }
    if (left <= 0) break;
  }
  return { x, y, angle };
}
