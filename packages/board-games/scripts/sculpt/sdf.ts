/** Clay for the piece maker: solids are written as distance functions, joined softly, then skinned with triangles. */
export type Solid = (x: number, y: number, z: number) => number;
export type P2 = [number, number];
export type P3 = [number, number, number];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Joins two solids with a fillet about `k` wide. */
export const join = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; };
/** Cuts `b` out of `a`, softening the edge by `k`. */
export const carve = (a: number, b: number, k: number) => -join(-a, b, k);
export const both = (a: number, b: number, k: number) => -join(-a, -b, k);

export function cone(a: P3, ra: number, b: P3, rb: number): Solid {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], yy = px * bx + py * by + pz * bz, zz = yy - l2;
    const cx = px * l2 - bx * yy, cy = py * l2 - by * yy, cz = pz * l2 - bz * yy, x2 = cx * cx + cy * cy + cz * cz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
  };
}
/** An egg, turned by `turn` radians in the side view. */
export function egg(c: P3, r: P3, turn = 0): Solid {
  const co = Math.cos(turn), si = Math.sin(turn);
  return (x, y, z) => {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2], u = dx * co + dy * si, v = -dx * si + dy * co;
    const k0 = Math.hypot(u / r[0], v / r[1], dz / r[2]), k1 = Math.hypot(u / (r[0] * r[0]), v / (r[1] * r[1]), dz / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
/** A smooth line through the given points. */
export function through(points: P2[], steps = 12): P2[] {
  const out: P2[] = [], at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) { const t = s / steps, f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); out.push([f(0), f(1)]); }
  }
  out.push(at(points.length - 1));
  return out;
}
/** Where a point lies along a line: how far away, how far along from 0 to 1, and on which side (left is positive). */
export function beside(line: P2[]) {
  const n = line.length - 1, len = [0];
  for (let i = 0; i < n; i++) len.push(len[i]! + Math.hypot(line[i + 1]![0] - line[i]![0], line[i + 1]![1] - line[i]![1]));
  const total = len[n]!, xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), lx = Math.min(...xs), hx = Math.max(...xs), ly = Math.min(...ys), hy = Math.max(...ys), out = { off: 0, along: 0, side: 1 };
  return (x: number, y: number, reach = Infinity) => {
    const ox = Math.max(lx - x, 0, x - hx), oy = Math.max(ly - y, 0, y - hy);
    if (ox * ox + oy * oy > reach * reach) { out.off = Infinity; return out; }
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = line[i]!, [bx, by] = line[i + 1]!, ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)), dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; out.along = (len[i]! + (len[i + 1]! - len[i]!) * t) / total; out.side = ex * dy - ey * dx >= 0 ? 1 : -1; }
    }
    out.off = Math.sqrt(best);
    return out;
  };
}
/** Distance to a closed outline, negative inside. */
export function outline(points: P2[]) {
  return (x: number, y: number) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[j]!, ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, l = ex * ex + ey * ey || 1e-12, t = clamp((wx * ex + wy * ey) / l), dx = wx - ex * t, dy = wy - ey * t;
      d = Math.min(d, dx * dx + dy * dy);
      const a = y >= ay, b = y < by, c = ex * wy > ey * wx;
      if ((a && b && c) || (!a && !b && !c)) s = -s;
    }
    return s * Math.sqrt(d);
  };
}

/** Drops the points of a curve that are not needed to stay within `off` of it. */
export function few(run: P2[], off: number): number[] {
  const keep = new Set([0, run.length - 1]), split = (a: number, b: number) => {
    let far = 0, at = -1; const [ax, ay] = run[a]!, [bx, by] = run[b]!, l = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((run[i]![0] - ax) * (by - ay) - (run[i]![1] - ay) * (bx - ax)) / l; if (d > far) { far = d; at = i; } }
    if (far > off) { keep.add(at); split(a, at); split(at, b); }
  };
  split(0, run.length - 1);
  return [...keep].sort((a, b) => a - b);
}

export type Skin = { at: Float32Array; normal: Float32Array; index: Uint32Array };
export const slope = (f: Solid, x: number, y: number, z: number, h = 0.0015): P3 => { const a = f(x + h, y, z) - f(x - h, y, z), b = f(x, y + h, z) - f(x, y - h, z), c = f(x, y, z + h) - f(x, y, z - h), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
/** Covers a solid with triangles about `cell` wide. Empty space is skipped in blocks. */
export function skin(f: Solid, low: P3, high: P3, cell: number, loose = 1.5): Skin {
  const B = 6, n = low.map((l, i) => Math.ceil((high[i]! - l) / cell / B) * B) as P3, [nx, ny, nz] = n, sx = nx + 1, sy = ny + 1, val = new Float32Array(sx * sy * (nz + 1)).fill(NaN), id = (i: number, j: number, k: number) => i + sx * (j + sy * k);
  const reach = cell * B * 0.87 * loose, live: P3[] = [];
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    if (Math.abs(f(low[0] + (i + B / 2) * cell, low[1] + (j + B / 2) * cell, low[2] + (k + B / 2) * cell)) > reach) continue;
    live.push([i, j, k]);
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) { const q = id(i + a, j + b, k + c); if (Number.isNaN(val[q]!)) val[q] = f(low[0] + (i + a) * cell, low[1] + (j + b) * cell, low[2] + (k + c) * cell); }
  }
  const vert = new Map<number, number>(), pos: number[] = [], index: number[] = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] as const, edge = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  const inBlock = (g: (i: number, j: number, k: number) => void) => { for (const [i, j, k] of live) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) g(i + a, j + b, k + c); };
  inBlock((i, j, k) => {
    const v = corner.map(([a, b, c]) => val[id(i + a, j + b, k + c)]!), under = v.filter((x) => x < 0).length;
    if (!under || under === 8) return;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [p, q] of edge) { const a = v[p]!, b = v[q]!; if (a < 0 === b < 0) continue; const t = a / (a - b), P = corner[p]!, Q = corner[q]!; x += P[0] + (Q[0] - P[0]) * t; y += P[1] + (Q[1] - P[1]) * t; z += P[2] + (Q[2] - P[2]) * t; m++; }
    vert.set(id(i, j, k), pos.length / 3);
    pos.push(low[0] + (i + x / m) * cell, low[1] + (j + y / m) * cell, low[2] + (k + z / m) * cell);
  });
  const quad = (a: number, b: number, c: number, d: number, way: boolean) => { const [p, q, r, s] = [a, b, c, d].map((v) => vert.get(v)); if (p === undefined || q === undefined || r === undefined || s === undefined) return; if (way) index.push(p, r, q, p, s, r); else index.push(p, q, r, p, r, s); };
  inBlock((i, j, k) => {
    const o = val[id(i, j, k)]!;
    if (j && k) { const e = val[id(i + 1, j, k)]!; if (o < 0 !== e < 0) quad(id(i, j, k), id(i, j - 1, k), id(i, j - 1, k - 1), id(i, j, k - 1), e < 0); }
    if (i && k) { const e = val[id(i, j + 1, k)]!; if (o < 0 !== e < 0) quad(id(i, j, k), id(i, j, k - 1), id(i - 1, j, k - 1), id(i - 1, j, k), e < 0); }
    if (i && j) { const e = val[id(i, j, k + 1)]!; if (o < 0 !== e < 0) quad(id(i, j, k), id(i - 1, j, k), id(i - 1, j - 1, k), id(i, j - 1, k), e < 0); }
  });
  const at = new Float32Array(pos), normal = new Float32Array(pos.length);
  for (let v = 0; v < at.length; v += 3) {
    for (let pull = 0; pull < 2; pull++) { const s = slope(f, at[v]!, at[v + 1]!, at[v + 2]!), d = clamp(f(at[v]!, at[v + 1]!, at[v + 2]!), -cell / 2, cell / 2); for (let c = 0; c < 3; c++) at[v + c]! -= s[c]! * d * 0.8; }
    normal.set(slope(f, at[v]!, at[v + 1]!, at[v + 2]!), v);
  }
  return { at, normal, index: new Uint32Array(index) };
}
