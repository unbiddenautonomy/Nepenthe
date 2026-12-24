/**
 * Carves the house set of pieces and writes each as a model, once for laptops and once, lighter, for phones.
 *
 *   node scripts/make-pieces.ts [name]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { knight, KNIGHT_BOX } from './sculpt/knight.ts';
import { glb, hollows, lathe, light, together, type Part } from './sculpt/mesh.ts';
import { skin, type P3 } from './sculpt/sdf.ts';
import { KNIGHT_TRIM, PIECES, solidOf, type Piece } from './sculpt/turned.ts';

const out = process.env.PIECES_DIR ?? new URL('../themes/house-set/pieces/', import.meta.url).pathname, only = process.argv[2];
mkdirSync(`${out}/phone`, { recursive: true });
const { foot, ...rest } = PIECES;
/** The knight stands on a turned foot, and looks away from its own player. */
const horse: Piece = { ...foot, height: 1.15, trim: KNIGHT_TRIM, head: { solid: (x, y, z) => knight(-z, y, x), low: [KNIGHT_BOX[0][2], KNIGHT_BOX[0][1], -KNIGHT_BOX[1][0]] as P3, high: [KNIGHT_BOX[1][2], KNIGHT_BOX[1][1], -KNIGHT_BOX[0][0]] as P3 } };
/** Triangles to spend, on a laptop and on a phone. */
const SPEND: Record<string, [number, number]> = { knight: [12_000, 4000], rook: [6000, 3400], queen: [6400, 3000], king: [6000, 2000], bishop: [6000, 2200] };

for (const [name, p] of Object.entries({ ...rest, knight: horse })) {
  if (only && only !== name) continue;
  const solid = solidOf(p), full = p.head && skin(p.head.solid, p.head.low, p.head.high, name === 'knight' ? 0.006 : 0.005), extra = p.trim?.solid && skin(p.trim.solid.solid, p.trim.solid.low, p.trim.solid.high, 0.006), said: string[] = [];
  for (const phone of [false, true]) {
    const around = p.head || name === 'pawn' ? (phone ? 20 : 44) : phone ? 28 : 64, off = phone ? 0.006 : 0.0022, most = SPEND[name]?.[+phone] ?? Infinity, turned = lathe(p.runs, around, off, phone ? 0 : p.flutes), body = [turned], parts: Part[] = [];
    const ring = p.trim?.runs ? lathe(p.trim.runs, phone ? 24 : 44, 0.003) : extra && p.trim?.solid ? await light(extra, phone ? 900 : 2600, p.trim.solid.solid, 0.003) : null;
    if (p.head && full) body.push(await light(full, most - turned.index.length / 3 - (ring?.index.length ?? 0) / 3, p.head.solid, phone ? 0.005 : 0.0025, phone ? 0.1 : 0.4));
    const all = together(body);
    parts.push({ name: 'body', skin: all, shade: hollows(all, solid) });
    if (ring) parts.push({ name: 'trim', skin: ring, shade: new Uint8Array(ring.at.length / 3).fill(255) });
    const file = await glb(parts);
    writeFileSync(`${out}/${phone ? 'phone/' : ''}${name}.glb`, file);
    said.push(`${parts.reduce((s, x) => s + x.skin.index.length / 3, 0)} triangles, ${(file.length / 1024).toFixed(1)} KB`);
  }
  console.log(`${name}: ${said.join('; phone ')}`);
}
