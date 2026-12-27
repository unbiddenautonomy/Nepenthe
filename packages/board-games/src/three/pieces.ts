/** Loads the models of the pieces. Each has a body, and may have a part in another material called trim. */
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { model } from '../../themes/index.ts';

export type Piece = { body: BufferGeometry; trim: BufferGeometry | null };
const known = new Map<string, Promise<Piece>>();
/** Plain numbers in the piece's own units, with how open each point is to the room kept as `worn`. */
function plain(m: Mesh): BufferGeometry {
  const from = m.geometry as BufferGeometry, p = from.getAttribute('position'), n = from.getAttribute('normal'), c = from.getAttribute('color'), g = new BufferGeometry(), at = new Float32Array(p.count * 3), normal = new Float32Array(p.count * 3), worn = new Float32Array(p.count).fill(1);
  for (let i = 0; i < p.count; i++) { at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3); normal.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3); if (c) worn[i] = c.getX(i); }
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setAttribute('worn', new BufferAttribute(worn, 1));
  g.setIndex(from.index ? Array.from(from.index.array) : Array.from({ length: p.count }, (_, i) => i));
  return g.applyMatrix4(m.matrixWorld);
}
export function loadPiece(theme: string, name: string, small: boolean): Promise<Piece> | null {
  const url = model(theme, name, small);
  if (!url) return null;
  let p = known.get(url);
  if (!p) {
    p = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]), { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url), parts: Record<string, BufferGeometry[]> = { body: [], trim: [] };
      scene.updateMatrixWorld(true);
      scene.traverse((x) => { if (x instanceof Mesh) (parts[(x.material as Material).name] ?? parts.body!).push(plain(x)); });
      return { body: mergeGeometries(parts.body!), trim: parts.trim!.length ? mergeGeometries(parts.trim!) : null };
    })();
    known.set(url, p); p.catch(() => known.delete(url));
  }
  return p;
}
