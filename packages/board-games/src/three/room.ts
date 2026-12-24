/**
 * The 3D board. It shows what the page tells it and decides nothing. It draws only while something moves:
 * a still board costs no frames.
 */
import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Quaternion, Raycaster, RingGeometry, Scene, ShadowMaterial, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3, WebGLRenderer, BackSide, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameId, Kind, Side } from '@nepenthe/board-core/game';
import { rng } from '@nepenthe/board-core/rng';
import { MODEL_NAMES, type Theme } from '../../themes/types.ts';
import { model } from '../../themes/index.ts';
import { area, BARS, dieSpot, extent, spot, TAKEN, TRAYS, type Token } from '../layout.ts';
import type { Arrow, Target } from '../session.ts';
import { build, crownBand, crownStone, cup, DIE, die, pips } from './shapes.ts';
import { material, type Finish } from './stuff.ts';
import { DEEP, makeTable, RIM, withCut } from './tables.ts';

export type View = {
  tokens: Token[]; glide: { id: number; stops: number[] } | null; turned: boolean; drag: { id: number; x: number; z: number } | null; picked: number | null; targets: Target[]; last: number[]; alarm: number | null; ready: number[]; cursor: number | null;
  arrows: Arrow[]; still: boolean; dice: { shown: boolean; roll: [number, number]; side: Side; ply: number; left: number[]; opening: boolean } | null;
};
export type Room = Awaited<ReturnType<typeof openRoom>> & {};

const GAMES: GameId[] = ['chess', 'checkers', 'backgammon'], APART = 34;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
type Path = { from: Vector3[]; start: number; long: number; lift: number };
type Body = { group: Group; token: Token; at: Vector3; size: number; tip: number; path: Path | null; goal: Vector3 };
type Table = { group: Group; board: Group | null; pieces: Group; marks: Group; bodies: Map<number, Body>; shade: InstancedMesh; view: View | null; turn: { from: number; to: number; start: number } | null; dice: { group: Group; key: string; start: number; from: Vector3[]; to: Vector3[]; end: Quaternion[] }; cup: Group };
type Kitted = { body: BufferGeometry; trim: BufferGeometry; height: number; own?: boolean };

/** Which way up a die lies for each number. */
const FACE: Record<number, [number, number, number]> = { 1: [0, 0, 0], 2: [-Math.PI / 2, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 5: [Math.PI / 2, 0, 0], 6: [Math.PI, 0, 0] };

export async function openRoom(o: { canvas: HTMLCanvasElement; theme: Theme; small: boolean; still: () => boolean; force: boolean }) {
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !o.force }); } catch { return null; }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0, 0);
  const finish: Finish = { small: o.small, sharp: Math.min(8, renderer.capabilities.getMaxAnisotropy()), clear: false };
  let ratio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);

  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 200), key = new DirectionalLight(), fill = new HemisphereLight(), pmrem = new PMREMGenerator(renderer);
  key.castShadow = true; key.shadow.mapSize.setScalar(o.small ? 1024 : 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.018; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -10.5, right: 10.5, top: 10, bottom: -10, near: 1, far: 40 });
  scene.add(key, key.target, fill);
  const ground = new Mesh(new PlaneGeometry(APART * 3 + 60, 80).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.34 }));
  ground.position.set(APART, -DEEP, 0); ground.receiveShadow = true; scene.add(ground);

  const softSpot = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 20, 64, 64, 64); r.addColorStop(0, 'rgb(0 0 0 / .62)'); r.addColorStop(0.55, 'rgb(0 0 0 / .26)'); r.addColorStop(1, 'rgb(0 0 0 / 0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c); })();
  const shadeMaterial = new MeshBasicMaterial({ map: softSpot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false });
  const tables = Object.fromEntries(GAMES.map((id, i): [GameId, Table] => {
    const group = new Group(), pieces = new Group(), marks = new Group(), shade = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMaterial, 40), dice = new Group(), bowl = new Group();
    group.position.x = i * APART; shade.frustumCulled = false; shade.renderOrder = 1;
    bowl.position.x = i * APART; bowl.visible = false;
    group.add(shade, marks, pieces, dice); scene.add(group, bowl);
    return [id, { group, board: null, pieces, marks, bodies: new Map(), shade, view: null, turn: null, dice: { group: dice, key: '', start: 0, from: [], to: [], end: [] }, cup: bowl }];
  })) as Record<GameId, Table>;

  // What the pieces are made of. A finished model from the theme's folder wins over the plain stand-in.
  let kit: { theme: Theme; shapes: Map<Kind, Kitted>; light: Material; dark: Material; lightTrim: Material; darkTrim: Material; band: BufferGeometry; stone: BufferGeometry; crown: Material; jewel: Material; die: BufferGeometry; pips: BufferGeometry; diceStuff: Material; pipStuff: Material; cup: BufferGeometry; cupStuff: Material | null; mark: Color; alarm: Color; paper: Color } | null = null;
  const bare = (g: BufferGeometry) => { const b = g.clone(); b.deleteAttribute('uv'); return b; };
  async function finished(theme: Theme, name: string): Promise<Kitted | null> {
    const url = model(theme.id, name, o.small);
    if (!url) return null;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { scene: root } = await new GLTFLoader().loadAsync(url);
    const slots: Record<string, BufferGeometry[]> = { body: [], trim: [] };
    root.updateMatrixWorld(true);
    root.traverse((x) => { if (x instanceof Mesh) { const g = bare(x.geometry as BufferGeometry).applyMatrix4(x.matrixWorld); (slots[(x.material as Material).name] ?? slots.body!).push(g.index ? g.toNonIndexed() : g); } });
    const body = mergeGeometries(slots.body!); body.computeBoundingBox();
    return { body, trim: slots.trim!.length ? mergeGeometries(slots.trim!) : new BufferGeometry().setFromPoints([]), height: body.boundingBox!.max.y, own: true };
  }

  function light(theme: Theme) {
    const { light: l } = theme, room = new Scene(), wall = new Mesh(new SphereGeometry(40, 24, 12), new MeshBasicMaterial({ color: l.sky, side: BackSide }));
    room.add(wall);
    const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: theme.page.ground2 })); floor.position.y = -4; room.add(floor);
    for (const w of l.windows) { const m = new Mesh(new BoxGeometry(w.size[0], w.size[1], 0.1), new MeshBasicMaterial({ color: new Color(w.colour).multiplyScalar(w.power) })); m.position.set(...w.at); m.lookAt(0, 0, 0); room.add(m); }
    const env = pmrem.fromScene(room, 0, 0.1, 100).texture;
    (scene.environment as Texture | null)?.dispose();
    scene.environment = env; scene.environmentIntensity = l.room;
    key.color.set(l.key); key.intensity = l.keyPower; fill.color.set(l.key); fill.groundColor.set(theme.page.ground2); fill.intensity = l.fill;
    renderer.toneMappingExposure = l.exposure;
    (ground.material as ShadowMaterial).opacity = theme.page.dark ? 0.5 : 0.3;
    room.traverse((x) => { if (x instanceof Mesh) { x.geometry.dispose(); (x.material as Material).dispose(); } });
  }

  let wearing = '', asked = 0;
  async function wear(theme: Theme) {
    if (wearing === theme.id) return;
    wearing = theme.id;
    const turn = ++asked, gem = !!theme.facets, kinds: Kind[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn', 'man', 'crown', 'checker'];
    const [stuff, boards, models] = await Promise.all([
      Promise.all((['light', 'dark', 'lightTrim', 'darkTrim', 'crown', 'jewel', 'dice', 'pips'] as const).map((s) => material(theme, s, finish))),
      Promise.all(GAMES.map((g) => makeTable(g, theme, finish))),
      Promise.all(kinds.map((k) => (MODEL_NAMES.includes(k) ? finished(theme, k) : null))),
      document.fonts?.ready,
    ]);
    const cupStuff = theme.cup ? await material(theme, theme.cup, finish) : null, ownDie = await finished(theme, 'die');
    if (turn !== asked) return;
    const [lightStuff, darkStuff, lightTrim, darkTrim, crown, jewel, diceStuff, pipStuff] = stuff as unknown as [Material, Material, Material, Material, Material, Material, Material, Material];
    kit = {
      theme, shapes: new Map(kinds.map((k, i) => [k, models[i] ?? build(k as 'king', o.small, gem)])), light: lightStuff, dark: darkStuff, lightTrim, darkTrim, band: crownBand(o.small), stone: crownStone(gem), crown, jewel,
      die: ownDie?.body ?? die(gem), pips: ownDie ? ownDie.trim : pips(gem), diceStuff, pipStuff, cup: cup(o.small), cupStuff, mark: new Color(theme.page.mark), alarm: new Color(theme.page.alarm), paper: new Color(theme.page.dark ? '#ffffff' : '#ffffff'),
    };
    light(theme);
    GAMES.forEach((id, i) => {
      const t = tables[id];
      if (t.board) { t.group.remove(t.board); t.board.traverse((x) => { if (x instanceof Mesh) x.geometry.dispose(); }); }
      t.board = boards[i]!; t.group.add(t.board);
      for (const b of t.bodies.values()) dress(b);
      t.dice.key = ''; t.cup.clear();
      if (cupStuff && id === 'backgammon' && !o.small) { const c = new Mesh(kit!.cup, cupStuff); c.castShadow = c.receiveShadow = true; t.cup.add(c); setDown(c, 1); }
      if (t.view) lay(id, t.view, true);
    });
    sparkle();
    draw();
    void tryClear(theme);
  }
  // The cup lies in front of the board after a throw, if the page leaves room for it there.
  const CUP = { x: 3.9, z: 6.95, size: 1.2 };
  function setDown(c: Object3D, k: number) {
    const up = Math.sin(Math.PI * k);
    c.scale.setScalar(CUP.size); c.position.set(CUP.x - up * 0.5, -DEEP + CUP.size * (0.5 + up * 1.1), CUP.z - up * 0.9); c.rotation.set(0, 0.42 - up * 0.3, 1.47 - up * 0.9);
  }
  /** Gives a piece its shape and material. Each takes its own cut of the stone, fixed by its number. */
  function dress(b: Body) {
    const { token: t } = b, k = kit!, shape = k.shapes.get(t.kind)!, r = rng(t.id * 31 + t.side, 'cut');
    b.group.clear();
    const geo = withCut(shape.body.clone(), r.below(1000) / 70, r.below(1000) / 70, r.below(1000) / 70, (r.below(628) / 100));
    const body = new Mesh(geo, t.side ? k.dark : k.light), trim = new Mesh(shape.trim, t.side ? k.darkTrim : k.lightTrim);
    body.castShadow = body.receiveShadow = true;
    b.group.add(body, trim);
    if (t.kind === 'crown' && !shape.own) { const band = new Mesh(k.band, k.crown), stone = new Mesh(withCut(k.stone.clone()), k.jewel); band.castShadow = true; b.group.add(band, stone); }
    // Knights face the other side, turned a little so their outline can be read from behind.
    b.group.rotation.y = t.kind === 'knight' ? (t.side ? Math.PI : 0) + 1.15 : k.theme.facets ? t.id * 0.21 : 0;
  }

  // Markers differ in shape as well as colour, and nothing reflects over them.
  const flat = (shape: BufferGeometry) => shape.rotateX(-Math.PI / 2);
  const square = (outer: number, inner: number) => { const s = new Shape(); s.moveTo(-outer, -outer); s.lineTo(outer, -outer); s.lineTo(outer, outer); s.lineTo(-outer, outer); s.closePath(); const h = new Shape(); h.moveTo(-inner, -inner); h.lineTo(-inner, inner); h.lineTo(inner, inner); h.lineTo(inner, -inner); h.closePath(); s.holes.push(h); return flat(new ShapeGeometry(s)); };
  const MARKS = { dot: flat(new CircleGeometry(0.15, 28)), rim: flat(new RingGeometry(0.15, 0.185, 28)), ring: flat(new RingGeometry(0.4, 0.475, 40)), picked: square(0.49, 0.42), last: square(0.49, 0.462), alarm: square(0.49, 0.41), alarm2: square(0.38, 0.35), cursor: square(0.5, 0.4) };
  const markStuff = new Map<string, MeshBasicMaterial>();
  const paint = (c: Color, opacity = 1) => { const k = `${c.getHexString()}${opacity}`; let m = markStuff.get(k); if (!m) { m = new MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }); markStuff.set(k, m); } return m; };
  const heightOf = (id: GameId, place: number) => (id === 'backgammon' && place >= BARS && place < TRAYS ? RIM.backgammon : 0);
  function mark(id: GameId, v: View) {
    const t = tables[id], k = kit!, put = (g: BufferGeometry, c: Color, x: number, z: number, y = 0.012, opacity = 1, order = 2) => { const m = new Mesh(g, paint(c, opacity)); m.position.set(x, y, z); m.renderOrder = order; t.marks.add(m); return m; };
    t.marks.clear();
    const at = (place: number, next = 0) => { const n = v.tokens.filter((x) => x.place === place).length, s = spot(id, { id: 0, side: 0, kind: 'man', place, order: Math.max(0, n - 1 + next) }, Math.max(1, n + next)); return { ...s, y: s.y + heightOf(id, place) + 0.012 }; };
    if (id !== 'backgammon') {
      for (const s of new Set(v.last)) { const p = at(s); put(MARKS.last, k.mark, p.x, p.z, 0.008, 0.75); }
      if (v.alarm !== null) { const p = at(v.alarm); put(MARKS.alarm, k.alarm, p.x, p.z); put(MARKS.alarm2, k.alarm, p.x, p.z); }
      if (v.picked !== null) { const p = at(v.picked); put(MARKS.picked, k.mark, p.x, p.z); }
      for (const s of v.ready) if (s !== v.picked) { const p = at(s); put(MARKS.ring, k.mark, p.x, p.z); }
      for (const g of v.targets) { const p = at(g.place); if (g.takes && v.tokens.some((x) => x.place === g.place)) put(MARKS.ring, k.mark, p.x, p.z); else { put(MARKS.dot, k.mark, p.x, p.z); put(MARKS.rim, k.paper, p.x, p.z); } }
    } else {
      if (v.picked !== null) { const p = at(v.picked); put(MARKS.ring, k.mark, p.x, p.z, p.y + 0.18); }
      for (const g of v.targets) { const p = g.takes ? at(g.place) : at(g.place, 1), y = g.takes ? p.y + 0.18 : p.y; put(g.takes ? MARKS.ring : MARKS.dot, k.mark, p.x, p.z, y); if (!g.takes) put(MARKS.rim, k.paper, p.x, p.z, y); }
    }
    if (v.cursor !== null) { const a = area(id, v.cursor), m = put(MARKS.cursor, k.mark, a.x + a.w / 2, a.z + a.d / 2, heightOf(id, v.cursor) + 0.02, 1, 3); m.scale.set(a.w, 1, a.d); }
    for (const a of v.arrows) {
      const f = at(a.from), to = at(a.to), len = Math.hypot(to.x - f.x, to.z - f.z);
      if (len < 0.1) continue;
      const s = new Shape(), w = 0.07, end = len - 0.42; s.moveTo(0, -w); s.lineTo(end, -w); s.lineTo(end, -0.2); s.lineTo(len - 0.1, 0); s.lineTo(end, 0.2); s.lineTo(end, w); s.lineTo(0, w); s.closePath();
      const m = put(flat(new ShapeGeometry(s)), k.mark, f.x, f.z, 0.03, a.faint ? 0.4 : 0.9, 4); m.rotation.y = -Math.atan2(to.z - f.z, to.x - f.x);
    }
  }

  const rest = (id: GameId, t: Token, count: number, turned: boolean) => { const s = spot(id, t, count, turned); return new Vector3(s.x, s.y < 0 ? -DEEP : s.y + heightOf(id, t.place), s.z); };
  function lay(id: GameId, v: View, jump = false) {
    const t = tables[id], now = performance.now(), before = t.view, first = !t.bodies.size || t.bodies.size !== v.tokens.length;
    t.view = v;
    if (!kit) return;
    if (first) { t.pieces.clear(); t.bodies.clear(); }
    const counts = new Map<number, number>();
    for (const x of v.tokens) counts.set(x.place, (counts.get(x.place) ?? 0) + 1);
    for (const x of v.tokens) {
      let b = t.bodies.get(x.id);
      const goal = rest(id, x, counts.get(x.place)!, v.turned), tray = id === 'backgammon' && x.place >= TRAYS, size = x.place >= TAKEN && id !== 'backgammon' ? (o.small ? 0.001 : 0.78) : 1;
      if (!b) { b = { group: new Group(), token: x, at: goal.clone(), size, tip: +tray, path: null, goal }; t.bodies.set(x.id, b); t.pieces.add(b.group); dress(b); b.group.position.copy(goal); b.group.scale.setScalar(size); tilt(b, id); continue; }
      const old = b.token;
      b.token = x;
      if (old.kind !== x.kind) dress(b);
      if (v.drag?.id === x.id) { b.path = null; b.goal = goal; b.at.set(v.drag.x, heightOf(id, x.place) + 0.42, v.drag.z); b.group.position.copy(b.at); continue; }
      b.tip = +tray;
      if (!b.goal.equals(goal) || before?.drag?.id === x.id) {
        const stops = v.glide?.id === x.id ? v.glide.stops.slice(1, -1).map((s) => rest(id, { ...x, place: s, order: 0 }, 1, v.turned)) : [], far = b.at.distanceTo(goal);
        b.goal = goal;
        b.path = v.still || jump ? null : { from: [b.at.clone(), ...stops, goal], start: now + (x.place >= TAKEN && id !== 'backgammon' ? 120 : 0), long: (before?.drag?.id === x.id ? 130 : 240 + Math.min(260, far * 26)) * (stops.length + 1), lift: before?.drag?.id === x.id ? 0 : x.kind === 'knight' || far > 2.5 || stops.length ? 0.55 : 0.16 };
        if (!b.path) { b.at.copy(goal); b.group.position.copy(goal); }
      }
      b.size = size; if (!b.path) { b.group.scale.setScalar(size); tilt(b, id); }
    }
    const want = (v.turned ? Math.PI : 0) + (id === 'backgammon' && upright ? -Math.PI / 2 : 0);
    if (!before || jump || v.still) { t.group.rotation.y = want; t.turn = null; }
    else if (Math.abs((t.turn?.to ?? t.group.rotation.y) - want) > 0.01) t.turn = { from: t.group.rotation.y, to: want, start: now };
    throwDice(t, v, now, jump);
    mark(id, v);
    if (before && !jump && (before.tokens !== v.tokens)) sparkle();
    draw();
  }
  const tilt = (b: Body, id: GameId) => { if (id === 'backgammon') { b.group.rotation.x = b.tip ? (b.token.side ? -1 : 1) * 1.5 : 0; if (b.tip) b.group.position.y = b.goal.y + 0.4; } };

  function throwDice(t: Table, v: View, now: number, jump: boolean) {
    const d = v.dice, box = t.dice, code = d?.shown ? `${d.ply}:${d.roll}` : '';
    if (code !== box.key) {
      box.key = code; box.group.clear();
      if (!d || !code) return;
      const r = rng(d.ply * 97 + d.roll[0] * 7 + d.roll[1], 'throw'), k = kit!;
      box.start = v.still || jump ? -1e6 : now; box.from = []; box.to = []; box.end = [];
      d.roll.forEach((n, i) => {
        const g = new Group(), body = new Mesh(withCut(k.die.clone(), r.below(99), r.below(99), r.below(99)), k.diceStuff), dots = new Mesh(k.pips, k.pipStuff);
        body.castShadow = true; g.add(body, dots); box.group.add(g);
        const side: Side = d.opening ? (i as Side) : d.side, s = d.opening ? dieSpot(side, 0, 1) : dieSpot(side, i, 2);
        box.to.push(new Vector3(s.x, DIE / 2, s.z + (r.below(30) - 15) / 100)); box.from.push(t.cup.visible && t.cup.children.length ? t.group.worldToLocal(new Vector3(GAMES.indexOf('backgammon') * APART + CUP.x - 1.2, 1.5, CUP.z - 1.4 + i * 0.3)) : new Vector3(s.x + (side ? -4 : 4), 2.6, (side ? -5 : 5) + i));
        const [x, y, z] = FACE[n]!, up = new Quaternion().setFromEuler(new Object3D().rotation.set(x, y, z)); box.end.push(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (r.below(100) - 50) / 90).multiply(up));
      });
    }
    if (!d || !code) return;
    const left = [...d.left];
    box.group.children.forEach((g, i) => { const k = left.indexOf(d.roll[i]!); if (k >= 0) left.splice(k, 1); g.userData.spent = k < 0 && !d.opening ? true : d.opening && !d.left.includes(d.roll[i]!); });
  }
  const SPIN = new Vector3(0.8, 0.3, 0.52).normalize(), tmpQ = new Quaternion(), tmpM = new Matrix4(), tmpV = new Vector3(), tmpS = new Vector3();
  /** Moves everything one step. Returns true while anything is still on its way. */
  function step(now: number) {
    let busy = false;
    for (const id of GAMES) {
      const t = tables[id];
      if (!t.group.visible) continue;
      if (t.turn) { const k = Math.min(1, (now - t.turn.start) / 700); t.group.rotation.y = t.turn.from + (t.turn.to - t.turn.from) * ease(k); if (k < 1) busy = true; else t.turn = null; }
      let i = 0;
      for (const b of t.bodies.values()) {
        if (b.path) {
          const { from, start, long, lift } = b.path, k = Math.max(0, Math.min(1, (now - start) / long)), legs = from.length - 1, along = Math.min(legs - 1e-6, k * legs), leg = Math.floor(along), f = ease(along - leg);
          b.at.lerpVectors(from[leg]!, from[leg + 1]!, k === 1 ? 1 : f); b.at.y += Math.sin(Math.PI * (k === 1 ? 0 : f)) * lift;
          const s = b.group.scale.x + (b.size - b.group.scale.x) * Math.min(1, k * 1.2); b.group.scale.setScalar(s); b.group.position.copy(b.at); tilt(b, id);
          if (k === 1) { b.path = null; b.at.copy(b.goal); b.group.scale.setScalar(b.size); } else busy = true;
        }
        const p = b.group.position, floor = p.y < -0.05 ? -DEEP : heightOf(id, b.token.place), up = Math.max(0, p.y - floor), wide = b.token.kind === 'king' || b.token.kind === 'queen' ? 1.06 : 0.98;
        const lying = b.tip ? 0.0001 : 1;
        tmpM.compose(tmpV.set(p.x, floor + 0.005, p.z), tmpQ.identity(), tmpS.setScalar(Math.max(0.0001, wide * b.group.scale.x * lying * (1 + up * 0.5) * (up > 1.4 ? 0.0001 : 1)))); t.shade.setMatrixAt(i++, tmpM);
      }
      const box = t.dice, tip = Math.min(1, (now - box.start) / 560);
      if (t.cup.visible && t.cup.children[0] && tip >= 0) { setDown(t.cup.children[0], tip); if (tip < 1) busy = true; }
      box.group.children.forEach((g, n) => {
        const long = 620 + n * 110, k = Math.max(0, Math.min(1, (now - box.start) / long)), hop = Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) ** 1.6, spent = !!g.userData.spent, size = spent ? 0.74 : 1;
        g.position.lerpVectors(box.from[n]!, box.to[n]!, 1 - (1 - k) ** 2.2); g.position.y = (DIE / 2) * g.scale.x + hop * box.from[n]!.y;
        g.quaternion.setFromAxisAngle(SPIN, (1 - k) ** 1.7 * (9 + n * 3)).multiply(box.end[n]!);
        g.scale.setScalar(k < 1 ? 1 : g.scale.x + (size - g.scale.x) * 0.3); if (Math.abs(g.scale.x - size) > 0.01 && k === 1) busy = true;
        if (k < 1) busy = true;
        tmpM.compose(tmpV.set(g.position.x, 0.006, g.position.z), tmpQ.identity(), tmpS.setScalar(0.95 * g.scale.x)); t.shade.setMatrixAt(i++, tmpM);
      });
      t.shade.count = i; t.shade.instanceMatrix.needsUpdate = true;
    }
    if (pan) { const k = Math.min(1, (now - pan.start) / 750); centre.lerpVectors(pan.from, pan.to, ease(k)); shift.lerpVectors(pan.fromShift, pan.toShift, ease(k)); far = pan.fromFar + (pan.toFar - pan.fromFar) * ease(k); if (k < 1) busy = true; else { pan = null; hideOthers(); } aim(); }
    if (now < shine) { const k = (shine - now) / 2000; scene.environmentRotation.set(0.05 * Math.sin(now / 260) * k, 0.12 * Math.sin(now / 340) * k, 0); busy = true; } else scene.environmentRotation.set(0, 0, 0);
    return busy;
  }
  let shine = 0;
  /** Cut stones twinkle for two seconds after a move, then rest. Never when the visitor asked for less motion. */
  function sparkle() { if (kit?.theme.light.sparkle && !o.still()) shine = performance.now() + 2000; }

  let asleep = true, closed = false, lost = false, frames = 0;
  const lately: number[] = [];
  function draw() { if (asleep && !closed && !lost) { asleep = false; requestAnimationFrame(frame); } }
  function frame(now: number) {
    if (closed || lost || !kit) { asleep = true; return; }
    const t0 = performance.now(), busy = step(now);
    renderer.render(scene, camera);
    frames++; lately.push(performance.now() - t0); if (lately.length > 90) lately.shift();
    if (busy) requestAnimationFrame(frame); else asleep = true;
  }

  // The camera looks down at one table and leaves room for the words beside it.
  let here: GameId = 'chess', upright = false, stage = new DOMRect(0, 0, 1, 1), hole = new DOMRect(0, 0, 1, 1), far = 30;
  const centre = new Vector3(), shift = new Vector2(), box = new Vector3();
  let pan: { from: Vector3; to: Vector3; fromShift: Vector2; toShift: Vector2; fromFar: number; toFar: number; start: number } | null = null;
  const lean = () => (upright ? 1.12 : 0.93);
  function aim() {
    const a = lean();
    camera.position.set(centre.x, centre.y + Math.sin(a) * far, centre.z + Math.cos(a) * far); camera.lookAt(centre);
    camera.aspect = stage.width / stage.height;
    camera.setViewOffset(stage.width, stage.height, -shift.x, -shift.y, stage.width, stage.height);
    camera.updateMatrixWorld();
    const l = kit?.theme.light.keyFrom ?? [-6, 13, -4]; key.position.set(centre.x + l[0], l[1], l[2]); key.target.position.set(centre.x, 0, 0);
  }
  /** Moves the camera back until the whole board fits the space the page leaves for it. */
  function frameFor(id: GameId) {
    const e = extent(id), W = e.wide / 2 + e.rim, D = e.deep / 2 + e.rim, [w, d] = id === 'backgammon' && upright ? [D, W] : [W, D], tall = id === 'chess' ? 1.35 : 0.25, a = lean(), t = Math.tan((camera.fov * Math.PI) / 360), pad = upright ? 6 : 14;
    const see = (r: number) => {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [-DEEP, 0, tall]) {
        box.set(sx * (y > 0.1 ? w - 0.9 : w), y, sz * (y > 0.1 ? d - 0.9 : d));
        const deep = r - (box.y * Math.sin(a) + box.z * Math.cos(a)), x = box.x / deep / t, up = (box.y * Math.cos(a) - box.z * Math.sin(a)) / deep / t;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, up); y1 = Math.max(y1, up);
      }
      const px = stage.height / 2; return { w: (x1 - x0) * px, h: (y1 - y0) * px, cx: ((x0 + x1) / 2) * px, cy: (-(y0 + y1) / 2) * px };
    };
    let lo = 8, hi = 140;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, s = see(m); if (s.w <= hole.width - pad && s.h <= hole.height - pad) hi = m; else lo = m; }
    const s = see(hi), room = stage.height / 2 / (hi - D * Math.cos(a)) / t * CUP.size * 1.35, fits = id === 'backgammon' && !upright && !!kit?.theme.cup && hole.height - pad - s.h > room;
    if (id === 'backgammon') { tables.backgammon.cup.visible = fits; if (fits) s.cy += room / 2; }
    const x = hole.x - stage.x + hole.width / 2 - stage.width / 2 - s.cx, y = hole.y - stage.y + hole.height / 2 - stage.height / 2 - s.cy;
    return { far: hi, shift: new Vector2(x, y) };
  }
  const hideOthers = () => { for (const id of GAMES) tables[id].group.visible = id === here; };
  function visit(id: GameId) {
    const to = new Vector3(GAMES.indexOf(id) * APART, 0, 0), f = frameFor(id), move = id !== here && !o.still() && kit;
    tables[id].group.visible = true;
    here = id;
    if (move) pan = { from: centre.clone(), to, fromShift: shift.clone(), toShift: f.shift, fromFar: far, toFar: f.far, start: performance.now() };
    else { pan = null; centre.copy(to); shift.copy(f.shift); far = f.far; hideOthers(); aim(); }
    draw();
  }

  const ray = new Raycaster(), mouse = new Vector2();
  /** The place under a finger, in the board's own units: the piece touched, or the board below it. */
  function pick(x: number, y: number, boardOnly = false) {
    const t = tables[here], r = o.canvas.getBoundingClientRect();
    mouse.set(((x - r.x) / r.width) * 2 - 1, -((y - r.y) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    if (!boardOnly) {
      const hit = ray.intersectObjects(t.pieces.children, true)[0];
      if (hit) { let g: Object3D = hit.object; while (g.parent && g.parent !== t.pieces) g = g.parent; for (const b of t.bodies.values()) if (b.group === g && (here === 'backgammon' || b.token.place < TAKEN)) return { x: b.goal.x, z: b.goal.z }; }
    }
    const { origin, direction } = ray.ray, far = -origin.y / direction.y;
    if (far <= 0) return null;
    const p = t.group.worldToLocal(origin.clone().addScaledVector(direction, far));
    return { x: p.x, z: p.z };
  }

  /** Where a place is on the page, for the checks. */
  function where(place: number, high = 0) {
    const a = area(here, place), t = tables[here], r = o.canvas.getBoundingClientRect(), p = t.group.localToWorld(new Vector3(a.x + a.w / 2, heightOf(here, place) + high, a.z + a.d / 2)).project(camera);
    return { x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height };
  }

  /** The time one full drawing takes, in milliseconds, waiting for the graphics chip to finish. */
  function measure(times = 3) {
    const gl = renderer.getContext(), px = new Uint8Array(4), all: number[] = [];
    for (let i = 0; i < times; i++) { const t = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t); }
    return all.sort((a, b) => a - b)[times >> 1]!;
  }
  /** See-through diamond makes the browser draw the scene again. It stays only where that still leaves a smooth frame. */
  async function tryClear(theme: Theme) {
    if (o.small || !theme.solid.light.gem?.clear || finish.clear) return;
    const plain = kit!.light, clear = await material(theme, 'light', { ...finish, clear: true });
    if (kit?.theme !== theme) return;
    const wear = (m: Material) => { for (const id of GAMES) for (const b of tables[id].bodies.values()) if (!b.token.side) (b.group.children[0] as Mesh).material = m; kit!.light = m; };
    wear(clear); measure(2);
    if (measure() > 12 && !location.search.includes('gems=clear')) wear(plain);
    draw();
  }

  o.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  o.canvas.addEventListener('webglcontextrestored', () => { lost = false; asleep = true; draw(); });
  const room = {
    wear, visit, pick, lay, where,
    fit(s: DOMRect, h: DOMRect, tall: boolean) {
      stage = s; hole = h;
      if (tall !== upright) { upright = tall; if (tables.backgammon.view) lay('backgammon', tables.backgammon.view, true); }
      renderer.setPixelRatio(ratio); renderer.setSize(s.width, s.height, false);
      visit(here);
    },
    measure, stats: () => ({ frames, asleep, /** The middle one of the last 90 frames, in milliseconds. */ script: lately.toSorted((a, b) => a - b)[lately.length >> 1] ?? 0, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    close() { closed = true; renderer.dispose(); pmrem.dispose(); },
  };
  stage = o.canvas.getBoundingClientRect(); hole = stage;
  await wear(o.theme);
  visit(here);
  // A device that needs too long for one drawing gets a coarser picture first, and the flat board if that is not enough.
  if (!o.force) { measure(1); let ms = measure(); if (ms > 24 && ratio > 1) { ratio = Math.max(1, ratio * 0.66); renderer.setPixelRatio(ratio); ms = measure(); } if (ms > 40) { room.close(); return null; } }
  return room;
}
