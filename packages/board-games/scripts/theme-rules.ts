/** The rules a theme folder has to keep. Returns what is wrong with it, each line starting with the file's name. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MODEL_NAMES, type Stuff, type Theme } from '../themes/types.ts';

export const LIMITS = { wide: 0.8, triangles: 6000, phoneTriangles: 1500, phone: 600 * 1024, laptop: 1.5 * 1024 * 1024 };

type Gltf = {
  scene?: number; scenes?: { nodes?: number[] }[]; nodes?: { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[]; materials?: { name?: string }[]; accessors?: { count: number; min?: number[]; max?: number[] }[]; buffers?: { uri?: string }[]; images?: unknown[];
};
function readGlb(file: string): Gltf {
  const b = readFileSync(file);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(16) !== 0x4e4f534a) throw new Error('is not a GLB file');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as Gltf;
}
type M = number[];
const times = (a: M, b: M): M => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i & 3)]! * b[(i >> 2) * 4 + k]!, 0));
function placed(n: NonNullable<Gltf['nodes']>[number]): M {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [(1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0, 2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0, 2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0, tx!, ty!, tz!, 1];
}
export function pieceProblems(file: string, most: number): string[] {
  const out: string[] = [];
  let g: Gltf;
  try { g = readGlb(file); } catch (e) { return [(e as Error).message]; }
  if (g.buffers?.some((b) => b.uri)) out.push('keeps its shape in a second file');
  if (g.images?.length) out.push('brings pictures of its own; the theme gives the material');
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  let triangles = 0, body = false;
  const visit = (i: number, m: M) => {
    const n = g.nodes![i]!, here = times(m, placed(n));
    if (n.mesh !== undefined) for (const p of g.meshes![n.mesh]!.primitives) {
      const at = g.accessors![p.attributes.POSITION!]!, slot = p.material === undefined ? undefined : g.materials?.[p.material]?.name;
      if (slot === 'body') body = true; else if (slot !== 'trim') out.push(`uses a material called "${slot ?? 'nothing'}"; only body and trim are known`);
      if ((p.mode ?? 4) !== 4) out.push('has a part that is not made of triangles');
      if (p.attributes.NORMAL === undefined) out.push('has a part without normals');
      triangles += (p.indices === undefined ? at.count : g.accessors![p.indices]!.count) / 3;
      if (!at.min || !at.max) { out.push('does not say how large it is'); continue; }
      for (let c = 0; c < 8; c++) { const v = [0, 1, 2].map((k) => ((c >> k) & 1 ? at.max![k]! : at.min![k]!)); for (let k = 0; k < 3; k++) { const x = here[k]! * v[0]! + here[4 + k]! * v[1]! + here[8 + k]! * v[2]! + here[12 + k]!; low[k] = Math.min(low[k]!, x); high[k] = Math.max(high[k]!, x); } }
    }
    for (const c of n.children ?? []) visit(c, here);
  };
  for (const n of g.scenes?.[g.scene ?? 0]?.nodes ?? []) visit(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  if (!body) out.push('has no part made of "body"');
  if (triangles > most) out.push(`has ${Math.round(triangles)} triangles; the limit is ${most}`);
  const die = /die\.glb$/.test(file), wide = Math.max(high[0]! - low[0]!, high[2]! - low[2]!);
  if (wide > LIMITS.wide + 1e-3) out.push(`is ${wide.toFixed(2)} wide; the limit is ${LIMITS.wide} of a square`);
  if (Math.abs(die ? low[1]! + high[1]! : low[1]!) > 0.005) out.push(die ? 'is not centred on its middle' : `stands at height ${low[1]!.toFixed(3)}; the base has to sit at 0`);
  if (Math.abs(low[0]! + high[0]!) > 0.1 || Math.abs(low[2]! + high[2]!) > 0.1) out.push('is not centred');
  return out;
}

export type Weight = { phone: number; laptop: number };
export async function themeProblems(dir: string): Promise<{ problems: string[]; weight: Weight; theme: Theme }> {
  const theme = ((await import(pathToFileURL(join(dir, 'theme.ts')).href)) as { default: Theme }).default, problems: string[] = [], name = dir.split('/').at(-1)!, weight: Weight = { phone: 0, laptop: 0 };
  const say = (file: string, what: string) => problems.push(`${name}/${relative(dir, join(dir, file))} ${what}`), size = (f: string) => statSync(join(dir, f)).size;
  if (theme.id !== name) say('theme.ts', `is called "${theme.id}"; its folder is called "${name}"`);
  const maps = new Set([...(Object.values(theme.solid) as Stuff[]).flatMap((s) => s.map ?? []), theme.cup?.map ?? [], theme.flat.squareLight, theme.flat.squareDark, theme.flat.bed].flat());
  const pictures = existsSync(join(dir, 'textures')) ? readdirSync(join(dir, 'textures')) : [];
  for (const m of maps) for (const f of [`${m}.webp`, `${m}.small.webp`]) if (!pictures.includes(f)) say(`textures/${f}`, 'is missing');
  for (const f of pictures) { if (![...maps].some((m) => f === `${m}.webp` || f === `${m}.small.webp`)) say(`textures/${f}`, 'is used by nothing'); weight[f.endsWith('.small.webp') ? 'phone' : 'laptop'] += size(`textures/${f}`); }
  const pieces = join(dir, 'pieces'), phone = join(pieces, 'phone'), list = (d: string) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name) : []);
  for (const [folder, most] of [['pieces', LIMITS.triangles], ['pieces/phone', LIMITS.phoneTriangles]] as const) for (const f of list(join(dir, folder))) {
    if (!f.endsWith('.glb') || !(MODEL_NAMES as string[]).includes(f.slice(0, -4))) { say(`${folder}/${f}`, `is not a piece; the names are ${MODEL_NAMES.join(', ')}`); continue; }
    for (const p of pieceProblems(join(dir, folder, f), most)) say(`${folder}/${f}`, p);
  }
  // A phone takes its own copy of a piece, and the full one when there is none.
  for (const f of list(pieces)) { weight.laptop += size(`pieces/${f}`); if (!list(phone).includes(f)) weight.phone += size(`pieces/${f}`); }
  for (const f of list(phone)) weight.phone += size(`pieces/phone/${f}`);
  for (const k of ['phone', 'laptop'] as const) if (weight[k] > LIMITS[k]) say('', `weighs ${Math.round(weight[k] / 1024)} KB on a ${k}; the limit is ${LIMITS[k] / 1024} KB`);
  return { problems, weight, theme };
}
export const themeFolders = (root: string) => readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'theme.ts'))).map((d) => join(root, d.name));
