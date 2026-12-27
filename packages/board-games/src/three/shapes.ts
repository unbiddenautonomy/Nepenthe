/** The few shapes made on the spot: dice, their pips, the dice cup and boxes with soft edges. Pieces are models. */
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Shape as Outline } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Run = [across: number, up: number][];
function lathe(runs: Run[], around: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], index: number[] = [];
  for (const run of runs) {
    const first = pos.length / 3;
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
/** A box with softened edges, centred on the origin. */
export function softBox(w: number, h: number, d: number, soft: number, round = 2): BufferGeometry {
  const o = new Outline(), x = w / 2 - soft, y = d / 2 - soft, r = Math.min(soft * 0.8, x, y);
  o.moveTo(-x + r, -y); o.lineTo(x - r, -y); o.quadraticCurveTo(x, -y, x, -y + r); o.lineTo(x, y - r); o.quadraticCurveTo(x, y, x - r, y); o.lineTo(-x + r, y); o.quadraticCurveTo(-x, y, -x, y - r); o.lineTo(-x, -y + r); o.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new ExtrudeGeometry(o, { depth: h - 2 * soft, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelSegments: round, curveSegments: round + 1 });
  g.translate(0, 0, -(h - 2 * soft) / 2); g.rotateX(-Math.PI / 2);
  g.deleteAttribute('uv');
  return g;
}

/** How wide a die is. */
export const DIE = 0.6;
export const die = () => softBox(DIE, DIE, DIE, 0.09, 4);
/** All 21 pips. Opposite faces add to seven: 1 is up, 2 faces the near side, 3 the right. */
export function pips(): BufferGeometry {
  const spots: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  const out: BufferGeometry[] = [], r = 0.054, apart = DIE / 4;
  for (let n = 1; n <= 6; n++) for (const [u, v] of spots[n]!) {
    const g = lathe([[[r, 0], [r * 0.93, 0.004], [0, 0.005]]], 14);
    g.translate(u * apart, DIE / 2 - 0.001, v * apart);
    if (n === 6) g.rotateX(Math.PI); else if (n === 2) g.rotateX(Math.PI / 2); else if (n === 5) g.rotateX(-Math.PI / 2); else if (n === 3) g.rotateZ(-Math.PI / 2); else if (n === 4) g.rotateZ(Math.PI / 2);
    out.push(g);
  }
  return mergeGeometries(out);
}
/** A dice cup, open at the top. */
export const cup = (small: boolean) => lathe([[[0, 0.02], [0.4, 0.02]], [[0.4, 0.02], [0.44, 0.06], [0.46, 0.3], [0.5, 0.95], [0.525, 1.0], [0.52, 1.05], [0.49, 1.06], [0.46, 1.03]], [[0.46, 1.03], [0.42, 0.3], [0.38, 0.12], [0, 0.1]]], small ? 24 : 48);
