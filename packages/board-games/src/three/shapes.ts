/** Turns the plain outlines into solid pieces, smooth for marble and wood, or cut into flat facets for gems. */
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Shape as Outline } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHAPES, type Run, type Shape } from '../../themes/stand-in/shapes.ts';

/** Keeps few enough points for a phone, without losing the ends of a run. */
const thin = (run: Run, keep: number): Run => { if (run.length <= 2) return run; const n = Math.max(2, Math.ceil((run.length - 1) * keep) + 1); return Array.from({ length: n }, (_, i) => run[Math.round((i * (run.length - 1)) / (n - 1))]!); };

function lathe(runs: Run[], around: number, keep: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], index: number[] = [];
  for (const full of runs) {
    const run = thin(full, keep), first = pos.length / 3;
    run.forEach((p, i) => {
      const a = run[Math.max(0, i - 1)]!, b = run[Math.min(run.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      for (let k = 0; k <= around; k++) { const t = (k / around) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); pos.push(p[0] * c, p[1], p[0] * s); nor.push(nx * c, ny, nx * s); }
    });
    for (let i = 0; i < run.length - 1; i++) for (let k = 0; k < around; k++) {
      const a = first + i * (around + 1) + k, b = a + around + 1;
      if (run[i]![0] > 1e-4) index.push(a, b, a + 1);
      if (run[i + 1]![0] > 1e-4) index.push(a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(index);
  return g;
}
/** Rows of a gem are turned half a step against each other, so the light meets triangles, as on a cut stone. */
function facets(runs: Run[], around: number): BufferGeometry {
  const line: Run = [];
  for (const p of runs.flat()) { const q = line.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.075) line.push(p); }
  const top = runs.at(-1)!.at(-1)!;
  if (line.at(-1) !== top) line.push(top);
  if (line[0]![0] > 0.001) line.unshift([0, line[0]![1]]);
  const at = (i: number, k: number) => { const [r, y] = line[i]!, t = ((k + (i % 2) / 2) / around) * Math.PI * 2; return [r * Math.cos(t), y, r * Math.sin(t)]; }, pos: number[] = [];
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < around; k++) {
    const o = i % 2, a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), d = at(i + 1, k + 1);
    if (o) pos.push(...a, ...c, ...d, ...a, ...d, ...b); else pos.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  return flat(pos);
}
function flat(pos: number[]) {
  const nor: number[] = [], keep: number[] = [];
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) continue;
    keep.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let k = 0; k < 3; k++) nor.push(nx / l, ny / l, nz / l);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(keep), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  return g;
}

/** A box with softened edges, centred on the origin. */
export function softBox(w: number, h: number, d: number, soft: number, round = 2): BufferGeometry {
  const o = new Outline(), x = w / 2 - soft, y = d / 2 - soft, r = Math.min(soft * 0.8, x, y);
  o.moveTo(-x + r, -y); o.lineTo(x - r, -y); o.quadraticCurveTo(x, -y, x, -y + r); o.lineTo(x, y - r); o.quadraticCurveTo(x, y, x - r, y); o.lineTo(-x + r, y); o.quadraticCurveTo(-x, y, -x, y - r); o.lineTo(-x, -y + r); o.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new ExtrudeGeometry(o, { depth: h - 2 * soft, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelSegments: round, curveSegments: round + 1 });
  g.translate(0, 0, -(h - 2 * soft) / 2); g.rotateX(-Math.PI / 2);
  g.deleteAttribute('uv');
  return g;
}
function ball(r: number, around: number, cut: boolean) {
  const run: Run = Array.from({ length: cut ? 4 : 7 }, (_, i, ) => { const n = cut ? 3 : 6, a = ((i / n) * 180 - 90) * (Math.PI / 180); return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r]; });
  return cut ? facets([run], Math.max(5, around >> 1)) : lathe([run], around, 1);
}
function cutOut(path: string, small: boolean): BufferGeometry {
  const o = new Outline();
  let at = [0, 0];
  for (const [, c, rest] of path.matchAll(/([MCL])([^MCLZ]*)/g)) {
    const n = rest!.match(/-?\d*\.?\d+/g)!.map(Number);
    if (c === 'M') { o.moveTo(n[0]!, n[1]!); at = n; } else if (c === 'L') o.lineTo(n[0]!, n[1]!);
    else for (let i = 0; i < n.length; i += 6) o.bezierCurveTo(n[i]!, n[i + 1]!, n[i + 2]!, n[i + 3]!, n[i + 4]!, n[i + 5]!);
  }
  void at;
  const thick = 0.2, soft = 0.055, g = new ExtrudeGeometry(o, { depth: thick, bevelEnabled: true, bevelThickness: soft, bevelSize: soft * 0.55, bevelOffset: -soft * 0.55, bevelSegments: small ? 2 : 5, curveSegments: small ? 5 : 12 });
  g.translate(0, 0, -thick / 2);
  // Broad at the neck and fine at the muzzle and ears, so it reads as carved and not as sawn board.
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), wide = 1.28 - Math.max(0, y - 0.3) * 0.62 - Math.max(0, x) * 0.75; p.setZ(i, p.getZ(i) * Math.max(0.42, wide)); }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.rotateY(Math.PI / 2);
  return g;
}
const plain = (g: BufferGeometry) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); return f; };

export type Parts = { body: BufferGeometry; trim: BufferGeometry; height: number };
export function build(name: keyof typeof SHAPES, small: boolean, gem: boolean): Parts {
  const s: Shape = SHAPES[name], around = gem ? 9 : small ? 20 : 44, keep = small ? 0.45 : 0.8, body = [gem ? facets(s.turned, around) : lathe(s.turned, around, keep)];
  for (const b of s.blocks ?? []) { const g = softBox(b.size[0], b.size[1], b.size[2], 0.012, 1); g.translate(...b.at); body.push(g); }
  for (const b of s.balls ?? []) { const g = ball(b.size, small ? 8 : 12, gem); g.translate(...b.at); body.push(g); }
  if (s.teeth) {
    const { inner, outer, from, to, count } = s.teeth;
    for (let i = 0; i < count; i++) {
      const o = new Outline(), a = (i / count) * Math.PI * 2, w = (Math.PI / count) * 1.15;
      o.absarc(0, 0, outer - 0.006, a, a + w, false); o.absarc(0, 0, inner + 0.006, a + w, a, true);
      const g = new ExtrudeGeometry(o, { depth: to - from, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: gem ? 1 : small ? 3 : 6 });
      g.rotateX(-Math.PI / 2); g.translate(0, from - 0.006, 0); body.push(g);
    }
  }
  if (s.cut) {
    const g = cutOut(s.cut, small || gem);
    body.push(gem ? flat(Array.from(plain(g).getAttribute('position').array)) : g);
  }
  return { body: mergeGeometries(body.map(plain)), trim: lathe(s.ring, gem ? 18 : small ? 24 : 44, small ? 0.5 : 1), height: s.height };
}
/** The metal band on a crowned checker, and the stone in the middle of it. */
export const crownBand = (small: boolean) => { const g = lathe([[[0.21, 0.29], [0.215, 0.33], [0.232, 0.343], [0.262, 0.343], [0.279, 0.33], [0.284, 0.29]]], small ? 24 : 44, 1); return g; };
export const crownStone = (gem: boolean) => { const g = gem ? facets([[[0.1, 0.29], [0.13, 0.325], [0.075, 0.365], [0, 0.37]]], 8) : lathe([[[0.1, 0.29], [0.115, 0.32], [0.08, 0.338], [0, 0.34]]], 24, 1); return g; };

/** How wide a die is. */
export const DIE = 0.6;
export function die(gem: boolean): BufferGeometry { const g = softBox(DIE, DIE, DIE, gem ? 0.07 : 0.09, gem ? 1 : 4); return gem ? flat(Array.from(plain(g).getAttribute('position').array)) : plain(g); }
/** All 21 pips. Opposite faces add to seven: 1 is up, 2 faces the near side, 3 the right. */
export function pips(gem: boolean): BufferGeometry {
  const spots: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  const out: BufferGeometry[] = [], r = gem ? 0.062 : 0.054, apart = DIE / 4;
  for (let n = 1; n <= 6; n++) for (const [u, v] of spots[n]!) {
    const g = gem ? facets([[[r, 0], [r * 0.7, r * 0.45], [0, r * 0.5]]], 6) : lathe([[[r, 0], [r * 0.93, 0.004], [0, 0.005]]], 14, 1);
    g.translate(u * apart, DIE / 2 - 0.001, v * apart);
    if (n === 6) g.rotateX(Math.PI); else if (n === 2) g.rotateX(Math.PI / 2); else if (n === 5) g.rotateX(-Math.PI / 2); else if (n === 3) g.rotateZ(-Math.PI / 2); else if (n === 4) g.rotateZ(Math.PI / 2);
    out.push(plain(g));
  }
  return mergeGeometries(out);
}
/** A dice cup, open at the top. */
export const cup = (small: boolean) => lathe([[[0, 0.02], [0.4, 0.02]], [[0.4, 0.02], [0.44, 0.06], [0.46, 0.3], [0.5, 0.95], [0.525, 1.0], [0.52, 1.05], [0.49, 1.06], [0.46, 1.03]], [[0.46, 1.03], [0.42, 0.3], [0.38, 0.12], [0, 0.1]]], small ? 24 : 48, 1);
