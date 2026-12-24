/** Turns outlines and solids into light meshes, shades their hollows, and writes them as GLB files. */
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import type { P2, Skin, Solid } from './sdf.ts';
import { few, slope } from './sdf.ts';
import type { Run } from './turned.ts';

/** `flutes` cuts that many fine grooves into upright walls, like the edge of a coin. */
export function lathe(runs: Run[], sides: number, off: number, flutes = 0): Skin {
  const at: number[] = [], normal: number[] = [], index: number[] = [];
  for (const run of runs) {
    // Only an upright wall carries the grooves, and only it needs that many sides.
    const wall = flutes > 0 && run[0]![0] > 0.3 && run.every((q) => q[0] === run[0]![0]), around = wall ? flutes * 4 : sides, rows = few(run, off), first = at.length / 3;
    for (const i of rows) {
      const [r, y] = run[i]!, a: P2 = run[Math.max(0, i - 1)]!, b: P2 = run[Math.min(run.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      const cut = wall ? 0.0055 : 0;
      for (let k = 0; k <= around; k++) {
        const t = (k / around) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), wave = Math.cos(t * flutes), q = r - cut * (0.5 - 0.5 * wave), side = cut ? (cut * 0.5 * flutes * Math.sin(t * flutes)) / r : 0, l2 = Math.hypot(1, side);
        at.push(q * c, y, q * s); normal.push((nx * (c - side * s)) / l2, ny, (nx * (s + side * c)) / l2);
      }
    }
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < around; k++) {
      const a = first + i * (around + 1) + k, b = a + around + 1;
      if (run[rows[i]!]![0] > 1e-4) index.push(a, b, a + 1);
      if (run[rows[i + 1]!]![0] > 1e-4) index.push(a + 1, b, b + 1);
    }
  }
  return { at: new Float32Array(at), normal: new Float32Array(normal), index: new Uint32Array(index) };
}
/** Fewer triangles, spent where the surface turns. */
export async function light(s: Skin, triangles: number, solid: Solid, h: number, crisp = 0.4): Promise<Skin> {
  await MeshoptSimplifier.ready;
  const [index] = MeshoptSimplifier.simplifyWithAttributes(s.index, s.at, 3, s.normal, 3, [crisp, crisp, crisp], null, triangles * 3, 1), used = new Map<number, number>(), at: number[] = [], normal: number[] = [], out = new Uint32Array(index.length);
  index.forEach((v, i) => { let n = used.get(v); if (n === undefined) { n = used.size; used.set(v, n); const p = [s.at[v * 3]!, s.at[v * 3 + 1]!, s.at[v * 3 + 2]!] as const; at.push(...p); normal.push(...slope(solid, ...p, h)); } out[i] = n; });
  return { at: new Float32Array(at), normal: new Float32Array(normal), index: out };
}
export function together(parts: Skin[]): Skin {
  const n = parts.reduce((s, p) => s + p.at.length, 0), at = new Float32Array(n), normal = new Float32Array(n), index: number[] = [];
  let o = 0;
  for (const p of parts) { at.set(p.at, o); normal.set(p.normal, o); for (const i of p.index) index.push(i + o / 3); o += p.at.length; }
  return { at, normal, index: new Uint32Array(index) };
}
/** How open each point is to the room, 0 to 1. Grooves and undercuts come out darker, as in carved stone. */
export function hollows(s: Skin, solid: Solid, reach = 0.32, rays = 40): Uint8Array {
  const out = new Uint8Array(s.at.length / 3), dirs = Array.from({ length: rays }, (_, i) => { const y = 1 - (i + 0.5) / rays, t = i * 2.399963, r = Math.sqrt(1 - y * y); return [r * Math.cos(t), y, r * Math.sin(t)] as const; });
  for (let v = 0; v < out.length; v++) {
    const [px, py, pz] = [s.at[v * 3]!, s.at[v * 3 + 1]!, s.at[v * 3 + 2]!], [nx, ny, nz] = [s.normal[v * 3]!, s.normal[v * 3 + 1]!, s.normal[v * 3 + 2]!], ax = Math.abs(nx) > 0.6 ? 0 : 1, l = Math.hypot(ax ? 0 : nz, ax ? nz : 0, ax ? ny : nx) || 1;
    const tx = ax ? 0 : nz / l, ty = ax ? -nz / l : 0, tz = ax ? ny / l : -nx / l, bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    let open = 0, all = 0;
    for (const [a, c, b] of dirs) {
      const dx = tx * a + nx * c + bx * b, dy = ty * a + ny * c + by * b, dz = tz * a + nz * c + bz * b;
      let free = 1;
      for (let t = 0.012; t < reach;) { const x = px + nx * 0.004 + dx * t, y = py + ny * 0.004 + dy * t, z = pz + nz * 0.004 + dz * t, d = Math.min(solid(x, y, z), y + 0.002); free = Math.min(free, 0.12 + (5 * d) / t); if (d < 0.0015) { free = Math.min(1, (t / reach) ** 1.5) * 0.7; break; } t += Math.max(0.012, d); }
      open += Math.max(0, Math.min(1, free)) * c; all += c;
    }
    out[v] = Math.round(255 * Math.max(0, Math.min(1, open / all)));
  }
  return out;
}

const UNIT = 16384;
export type Part = { name: 'body' | 'trim'; skin: Skin; shade: Uint8Array };
/** One mesh with one stretch for each material. Places are whole numbers, scaled back by the node, and the file is packed. */
export async function glb(parts: Part[]): Promise<Buffer> {
  await MeshoptEncoder.ready;
  const packed: Buffer[] = [], views: unknown[] = [], accessors: unknown[] = [], primitives: unknown[] = [];
  let from = 0, whole = 0;
  const put = (data: Uint8Array, count: number, stride: number, mode: 'ATTRIBUTES' | 'TRIANGLES') => {
    const b = Buffer.from(MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode)), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
    views.push({ buffer: 1, byteOffset: whole, byteLength: data.length, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target: mode === 'ATTRIBUTES' ? 34962 : 34963, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: from, byteLength: b.length, byteStride: stride, mode, count } } });
    packed.push(b, pad); from += b.length + pad.length; whole += Math.ceil(data.length / 4) * 4;
    return views.length - 1;
  };
  for (const { skin: s, shade } of parts) {
    const order = new Uint32Array(s.index), [remap, n] = MeshoptEncoder.reorderMesh(order, true, true), pos = Buffer.alloc(n * 8), nor = Buffer.alloc(n * 4), col = Buffer.alloc(n * 4), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    remap.forEach((v, old) => {
      if (v >= n) return;
      for (let c = 0; c < 3; c++) { const p = Math.round(s.at[old * 3 + c]! * UNIT); pos.writeInt16LE(p, v * 8 + c * 2); low[c] = Math.min(low[c]!, p); high[c] = Math.max(high[c]!, p); nor.writeInt8(Math.max(-127, Math.min(127, Math.round(s.normal[old * 3 + c]! * 127))), v * 4 + c); col[v * 4 + c] = shade[old]!; }
      col[v * 4 + 3] = 255;
    });
    const a = accessors.length, index = new Uint16Array(order);
    accessors.push({ bufferView: put(pos, n, 8, 'ATTRIBUTES'), componentType: 5122, count: n, type: 'VEC3', min: low, max: high }, { bufferView: put(nor, n, 4, 'ATTRIBUTES'), componentType: 5120, normalized: true, count: n, type: 'VEC3' }, { bufferView: put(col, n, 4, 'ATTRIBUTES'), componentType: 5121, normalized: true, count: n, type: 'VEC4' }, { bufferView: put(new Uint8Array(index.buffer), index.length, 2, 'TRIANGLES'), componentType: 5123, count: index.length, type: 'SCALAR' });
    primitives.push({ attributes: { POSITION: a, NORMAL: a + 1, COLOR_0: a + 2 }, indices: a + 3, material: primitives.length });
  }
  const used = ['KHR_mesh_quantization', 'EXT_meshopt_compression'], bin = Buffer.concat(packed);
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, extensionsUsed: used, extensionsRequired: used, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, scale: [1 / UNIT, 1 / UNIT, 1 / UNIT] }], materials: parts.map((p) => ({ name: p.name })),
    meshes: [{ primitives }], buffers: [{ byteLength: bin.length }, { byteLength: whole, extensions: { EXT_meshopt_compression: { fallback: true } } }], bufferViews: views, accessors,
  }));
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(bin.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, mid, bin]);
}
