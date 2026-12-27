/** The room a theme stands in, as far as a polished surface can see it: walls, floor and windows. */
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry, type Material, type PMREMGenerator, type Texture } from 'three';
import type { Theme } from '../../themes/types.ts';

export function reflections(theme: Theme, pmrem: PMREMGenerator): Texture {
  const { light: l } = theme, room = new Scene();
  room.add(new Mesh(new SphereGeometry(40, 24, 12), new MeshBasicMaterial({ color: l.sky, side: BackSide })));
  const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: theme.page.ground2 })); floor.position.y = -4; room.add(floor);
  for (const w of l.windows) { const m = new Mesh(new BoxGeometry(w.size[0], w.size[1], 0.1), new MeshBasicMaterial({ color: new Color(w.colour).multiplyScalar(w.power) })); m.position.set(...w.at); m.lookAt(0, 0, 0); room.add(m); }
  const seen = pmrem.fromScene(room, 0, 0.1, 100).texture;
  room.traverse((x) => { if (x instanceof Mesh) { x.geometry.dispose(); (x.material as Material).dispose(); } });
  return seen;
}
