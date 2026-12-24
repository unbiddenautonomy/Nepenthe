/** The three boards: frame, squares or points, inlaid line and lettering. Pieces are added by the room. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ExtrudeGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, type GameId } from '@nepenthe/board-core';
import type { Theme } from '../../themes/types.ts';
import { column, extent } from '../layout.ts';
import { softBox } from './shapes.ts';
import { material, type Finish } from './stuff.ts';

/** How deep a board is, and how far its rim stands above the playing surface. */
export const DEEP = 0.46, RIM = { chess: 0.05, checkers: 0.05, backgammon: 0.15 };
type Rect = { x: number; z: number; w: number; d: number };

export function withCut(g: BufferGeometry, x = 0, y = 0, z = 0, turn = 0) {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a[i * 4] = x; a[i * 4 + 1] = y; a[i * 4 + 2] = z; a[i * 4 + 3] = turn; }
  g.setAttribute('cut', new BufferAttribute(a, 4));
  if (!g.hasAttribute('worn')) g.setAttribute('worn', new BufferAttribute(new Float32Array(n).fill(1), 1));
  return g;
}
const holes = (game: GameId): Rect[] => (game === 'backgammon' ? [{ x: -7.16, z: -5.36, w: 6.08, d: 10.72 }, { x: -0.16, z: -5.36, w: 6.08, d: 10.72 }, { x: 6.1, z: -5.36, w: 1.08, d: 10.72 }] : [{ x: -4.03, z: -4.03, w: 8.06, d: 8.06 }]);

function block(W: number, D: number, rim: number, cuts: Rect[]) {
  const soft = 0.035, o = new Shape(), rect = (p: Path, r: Rect) => { p.moveTo(r.x, r.z); p.lineTo(r.x + r.w, r.z); p.lineTo(r.x + r.w, r.z + r.d); p.lineTo(r.x, r.z + r.d); p.closePath(); };
  rect(o, { x: -W / 2 + soft, z: -D / 2 + soft, w: W - 2 * soft, d: D - 2 * soft });
  for (const h of cuts) { const p = new Path(); rect(p, { x: h.x - soft, z: h.z - soft, w: h.w + 2 * soft, d: h.d + 2 * soft }); o.holes.push(p); }
  const g = new ExtrudeGeometry(o, { depth: DEEP + rim - 2 * soft, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelSegments: 3 });
  g.rotateX(Math.PI / 2); g.translate(0, rim - soft, 0); g.deleteAttribute('uv');
  return withCut(g);
}
/** Four rails with their corners cut at 45 degrees, and straight pieces for anything between. Each keeps its own run of grain. */
function rails(game: GameId, W: number, D: number, rim: number, cuts: Rect[], draw: ReturnType<typeof rng>) {
  const inner = { w: Math.max(...cuts.map((c) => c.x + c.w)) - Math.min(...cuts.map((c) => c.x)), d: cuts[0]!.d }, high = DEEP + rim, soft = 0.025, out: BufferGeometry[] = [];
  const any = () => draw.below(1000) / 100;
  for (let i = 0; i < 4; i++) {
    const [long, short, off] = i % 2 ? [W, inner.w, D / 2] : [D, inner.d, W / 2], wide = (i % 2 ? D - inner.d : W - inner.w) / 2, o = new Shape();
    o.moveTo(0 - soft, -long / 2 + soft * 2); o.lineTo(0 - soft, long / 2 - soft * 2); o.lineTo(-wide + soft, short / 2 - soft * 0.2); o.lineTo(-wide + soft, -short / 2 + soft * 0.2); o.closePath();
    const g = new ExtrudeGeometry(o, { depth: high - 2 * soft, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelSegments: 2 });
    g.rotateX(Math.PI / 2); g.translate(0, rim - soft, 0); g.deleteAttribute('uv');
    withCut(g, any(), any(), any());
    g.translate(off, 0, 0); g.rotateY((i * Math.PI) / 2);
    out.push(g);
  }
  if (game === 'backgammon') for (const [x, w] of [[-0.62, 0.92], [6.01, 0.18]] as const) { const g = softBox(w, high, cuts[0]!.d, 0.025, 2); g.translate(0, rim - high / 2, 0); withCut(g, any(), any(), any()); g.translate(x, 0, 0); out.push(g); }
  return mergeGeometries(out.map((g) => (g.index ? g.toNonIndexed() : g)));
}
/** Hollow rectangles for the inlaid metal line. */
function inlay(cuts: Rect[], y: number, wide: number, gap: number) {
  const parts: BufferGeometry[] = [];
  for (const c of cuts) for (const [x, z, w, d] of [[c.x + c.w / 2, c.z - gap, c.w + 2 * gap + wide, wide], [c.x + c.w / 2, c.z + c.d + gap, c.w + 2 * gap + wide, wide], [c.x - gap, c.z + c.d / 2, wide, c.d + 2 * gap], [c.x + c.w + gap, c.z + c.d / 2, wide, c.d + 2 * gap]] as const) { const g = new BoxGeometry(w, 0.02, d); g.translate(x, y - 0.004, z); parts.push(g); }
  return mergeGeometries(parts);
}
function lettering(colour: string) {
  const c = document.createElement('canvas'), S = 1024, U = S / 9.24;
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${Math.round(U * 0.27)}px Commissioner, sans-serif`;
  for (let i = 0; i < 8; i++) for (const far of [0, 1]) {
    g.save(); g.translate(S / 2, S / 2); if (far) g.rotate(Math.PI);
    g.fillText('abcdefgh'[far ? 7 - i : i]!, (i - 3.5) * U, 4.345 * U); g.fillText(String(far ? 8 - i : i + 1), -4.345 * U, (3.5 - i) * U); g.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export async function makeTable(game: GameId, theme: Theme, o: Finish): Promise<Group> {
  const g = new Group(), { wide, deep, rim } = extent(game), W = wide + rim * 2, D = deep + rim * 2, up = RIM[game], cuts = holes(game), draw = rng(7, 'boards', game.length), any = () => draw.below(1000) / 50;
  const [frame, line, bed] = await Promise.all([material(theme, 'frame', o, true), material(theme, 'line', o), material(theme, 'bed', o, true)]);
  const add = (geo: BufferGeometry, m: Material, casts = false) => { const x = new Mesh(geo, m); x.receiveShadow = true; x.castShadow = casts; g.add(x); return x; };
  add(theme.frame === 'mitred' ? rails(game, W, D, up, cuts, draw) : block(W, D, up, cuts), frame, true);
  if (theme.strip && game !== 'backgammon') {
    const strip = await material(theme, theme.strip, o, true);
    add(inlay(cuts, up, 0.022, 0.07), line); add(withCut(inlay(cuts, up, 0.085, 0.125)), strip); add(inlay(cuts, up, 0.022, 0.18), line);
    // The outer edge of the frame is bound in metal too.
    add(inlay([{ x: -W / 2, z: -D / 2, w: W, d: D }], up, 0.022, -0.09), line);
  } else add(inlay(cuts, up, game === 'backgammon' ? 0.045 : 0.055, game === 'backgammon' ? 0.075 : 0.1), line);
  const floor = new BoxGeometry(W - 0.2, 0.2, D - 0.2); floor.translate(0, -0.1 - (game === 'backgammon' ? 0 : 0.03), 0); add(withCut(floor.toNonIndexed(), any(), 0, any()), bed);

  const spread = (geo: BufferGeometry, m: Material, at: Matrix4[]) => {
    const cut = new Float32Array(at.length * 4), mesh = new InstancedMesh(geo, m, at.length);
    at.forEach((x, i) => { mesh.setMatrixAt(i, x); cut.set([any(), any(), any(), theme.frame === 'mitred' ? 0 : draw.below(4) * (Math.PI / 2)], i * 4); });
    geo.setAttribute('cut', new InstancedBufferAttribute(cut, 4));
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  if (game === 'backgammon') {
    const [a, b] = await Promise.all([material(theme, 'pointA', o, true), material(theme, 'pointB', o, true)]);
    const tri = () => { const s = new Shape(); s.moveTo(-0.45, 0); s.lineTo(0.45, 0); s.lineTo(0, 4.72); s.closePath(); const e = new ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 1 }); e.rotateX(-Math.PI / 2); e.deleteAttribute('uv'); return e; };
    const at: [Matrix4[], Matrix4[]] = [[], []];
    for (let p = 0; p < 24; p++) { const { x, up: way } = column(p); at[p % 2 === 0 ? 0 : 1]!.push((way === 1 ? new Matrix4().makeRotationY(Math.PI) : new Matrix4()).setPosition(x, 0, way * -5.34)); }
    spread(tri(), a, at[0]); spread(tri(), b, at[1]);
  } else {
    const [light, dark] = await Promise.all([material(theme, 'squareLight', o, true), material(theme, 'squareDark', o, true)]), tile = () => { const t = softBox(0.994, 0.1, 0.994, 0.01, 1); t.translate(0, -0.05, 0); return t; };
    const at: [Matrix4[], Matrix4[]] = [[], []];
    for (let s = 0; s < 64; s++) at[(s + (s >> 3)) % 2 === 0 ? 1 : 0]!.push(new Matrix4().makeTranslation((s & 7) - 3.5, 0, 3.5 - (s >> 3)));
    spread(tile(), light, at[0]); spread(tile(), dark, at[1]);
    if (theme.grid) { const bars = Array.from({ length: 18 }, (_, i) => { const at = (i >> 1) - 4, b = i % 2 ? new BoxGeometry(8.02, 0.012, 0.022) : new BoxGeometry(0.022, 0.012, 8.02); b.translate(i % 2 ? 0 : at, -0.0035, i % 2 ? at : 0); return b; }); add(mergeGeometries(bars), line); }
    const words = new Mesh(new PlaneGeometry(9.24, 9.24).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: lettering(theme.page.dark ? theme.flat.line : '#56636b'), transparent: true, roughness: 0.4, metalness: theme.page.dark ? 0.6 : 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    words.position.y = up + 0.003; words.receiveShadow = true; g.add(words);
  }
  return g;
}
