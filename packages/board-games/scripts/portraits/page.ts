/** Runs in a browser: draws each piece alone, in its theme's light, for the flat board. */
import { ACESFilmicToneMapping, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, WebGLRenderer } from 'three';
import { CELL, KINDS } from '../../src/portrait.ts';
import { reflections } from '../../src/three/light.ts';
import { loadPiece } from '../../src/three/pieces.ts';
import { material } from '../../src/three/stuff.ts';
import { withCut } from '../../src/three/tables.ts';
import { theme as find, wearing } from '../../themes/index.ts';
import type { Stuff } from '../../themes/types.ts';

const canvas = document.createElement('canvas'), renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }), pmrem = new PMREMGenerator(renderer);
renderer.toneMapping = ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.setClearColor(0, 0);
/** How far the eye stands above the board, and how much a tall piece is lowered to fit its square. */
const VIEW: Partial<Record<(typeof KINDS)[number], { lean: number; low: number; size: number }>> = { man: { lean: 70, low: 1, size: 1 }, crown: { lean: 62, low: 1, size: 1 }, checker: { lean: 80, low: 1, size: 1 } }, STANDING = { lean: 24, low: 0.7, size: 0.86 };
const spot = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 30, 64, 64, 64); r.addColorStop(0, 'rgb(0 0 0 / .6)'); r.addColorStop(1, 'rgb(0 0 0 / 0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c); })();

async function sheet(id: string, stone: string | undefined, side: 0 | 1, square: number) {
  const theme = wearing(find(id)!, stone), scene = new Scene(), l = theme.light, key = new DirectionalLight(l.key, l.keyPower), W = Math.round(CELL.wide * square), H = Math.round(CELL.high * square);
  scene.environment = reflections(theme, pmrem); scene.environmentIntensity = l.room; renderer.toneMappingExposure = l.exposure;
  key.position.set(-4, 11, 5); key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.normalBias = 0.012; key.shadow.radius = 4; Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  scene.add(key, new HemisphereLight(l.key, theme.page.ground2, l.fill));
  // The lamp stands close here, so a dark stone that gives light back would come out too pale beside the light side.
  const { dark, light } = theme.solid, calm: Stuff = !dark.sheen && !dark.soak ? dark : {
    ...dark, polish: (dark.polish ?? 0) * 0.7, colour: `#${new Color(dark.colour ?? '#ffffff').multiplyScalar(0.6).getHexString()}`,
    ...(dark.sheen ? { sheen: { ...dark.sheen, power: dark.sheen.power * 0.24 } } : {}), ...(dark.soak ? { soak: { ...dark.soak, deep: dark.soak.deep * 0.8 } } : {}),
  }, stuff = side ? calm : light;
  const body = await material(theme, stuff, { small: false, sharp: 8 }), band = theme.band ? await material(theme, theme.band, { small: false, sharp: 8 }) : null, crown = await material(theme, 'crown', { small: false, sharp: 8 });
  renderer.setPixelRatio(1); renderer.setSize(W * KINDS.length, H); renderer.setScissorTest(true);
  for (const [i, kind] of KINDS.entries()) {
    const { lean, low, size } = VIEW[kind] ?? STANDING, p = (await loadPiece(id, kind, false))!, g = new Group(), a = (lean * Math.PI) / 180, m = new Mesh(withCut(p.body.clone(), i * 1.7, i * 0.9 + side, i * 2.3, i), body);
    m.castShadow = m.receiveShadow = true; g.add(m);
    const trim = kind === 'crown' ? crown : band; if (p.trim && trim) g.add(new Mesh(p.trim, trim));
    g.scale.set(1, low, 1); g.rotation.y = kind === 'knight' ? 1.45 : kind === 'bishop' ? -0.5 : 0; scene.add(g);
    const under = new Mesh(new PlaneGeometry(1.02, 1.02).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: spot, transparent: true, toneMapped: false })), cast = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.16 }));
    under.position.set(0.02, 0.001, 0.03); cast.receiveShadow = true; g.add(under, cast);
    const w = CELL.wide / size, h = CELL.high / size, cam = new OrthographicCamera(-w / 2, w / 2, h - CELL.foot / size, -CELL.foot / size, 0.1, 30);
    // The foot of a standing piece, and the middle of a flat one, sits at the same height in every cell.
    cam.position.set(0, Math.sin(a) * 10, Math.cos(a) * 10); cam.lookAt(0, 0, 0);
    if (lean > 45) { cam.top = h / 2 + (kind === 'crown' ? 0.12 : 0.03); cam.bottom = -h / 2 + (kind === 'crown' ? 0.12 : 0.03); } else { cam.top = h - CELL.foot / size; cam.bottom = -CELL.foot / size; }
    cam.updateProjectionMatrix();
    renderer.setViewport(i * W, 0, W, H); renderer.setScissor(i * W, 0, W, H); renderer.render(scene, cam); scene.remove(g);
  }
  return canvas.toDataURL('image/png');
}
Object.assign(window, { sheet });
