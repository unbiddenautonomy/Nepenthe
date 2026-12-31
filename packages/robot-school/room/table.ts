/** Draws any of the room's tables from its own numbers, on a plain 2D canvas. */
import { seats } from '../core/feast/layout.ts';
import { filled } from '../core/feast/task.ts';
import { FEAST, KINDS, type Kind } from '../core/feast/spec.ts';
import { HEAD, here, kindOf, outlineAt, PART, thingAt, wallAt, type Table } from '../core/feast/world.ts';
import { isSmall } from '../core/feast/game.ts';
import { SPOON } from '../core/shapes.ts';
import { SPEC } from '../core/spec.ts';
import { INK, LOOK } from './look.ts';

export interface TableView {
  /** Draws a frame. `over` draws on top, in the table's own lengths, with the width that a thin line has there. */
  draw(world: Table, over?: (pen: CanvasRenderingContext2D, line: number) => void): void;
  /** A pointer's place on the table, which may be off its edge. */
  at(event: { clientX: number; clientY: number }): [number, number];
}

export function tableView(canvas: HTMLCanvasElement): TableView {
  const pen = canvas.getContext('2d')!;
  /** How many dots the canvas is wide, how long the table's side is, and how wide a line is on it. A big table's lines are a little wider, so that they are still there on a phone. */
  let dots = 0, side = 1, line: number = LOOK.line;
  const fit = () => { dots = Math.max(1, Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1))); if (canvas.width !== dots) canvas.width = canvas.height = dots; };
  new ResizeObserver(fit).observe(canvas); fit();
  const round = (x: number, y: number, r: number) => { pen.beginPath(); pen.arc(x, y, r, 0, 2 * Math.PI); };
  /** The spoon's outline: a thin rounded bar with a disc at the bowl. */
  const spoon = (x: number, y: number, cos: number, sin: number) => {
    pen.beginPath();
    const turn = Math.atan2(sin, cos), h = SPOON.half, t = SPOON.thick, b = SPOON.bowl, away = Math.asin(t / b), bx = x + SPOON.bowlAt * cos, by = y + SPOON.bowlAt * sin;
    pen.arc(x - h * cos, y - h * sin, t, turn + Math.PI / 2, turn + 1.5 * Math.PI);
    pen.arc(bx, by, b, turn + Math.PI + away, turn + Math.PI - away);
    pen.closePath();
  };
  const paint = (fill: string | CanvasGradient | null, edge: string, wide = line, dash: readonly number[] = []) => { if (fill) { pen.fillStyle = fill; pen.fill(); } pen.setLineDash(dash as number[]); pen.lineWidth = wide; pen.strokeStyle = edge; pen.stroke(); pen.setLineDash([]); };
  /** Fills the path with a colour that throws a soft shadow, so that a thing stands on the table and an outline does not. */
  const stand = (fill: string) => { pen.save(); pen.shadowColor = INK.shade; pen.shadowBlur = (LOOK.shadow.soft * dots) / side; pen.shadowOffsetY = (LOOK.shadow.down * dots) / side; pen.fillStyle = fill; pen.fill(); pen.restore(); };
  /** Brushed steel, lit from the top left. */
  const steel = (x: number, y: number, r: number) => { const g = pen.createLinearGradient(x - r * 0.7, y - r, x + r * 0.7, y + r); g.addColorStop(0, INK.steel); g.addColorStop(0.45, INK.steelLow); g.addColorStop(0.6, INK.steel); g.addColorStop(1, INK.steelLow); return g; };
  /** A cloth or a tray: a rounded sheet with a seam inside its edge. */
  const sheet = (x: number, y: number, turn: number, left: number, top: number, wide: number, tall: number, rim: number) => { pen.save(); pen.translate(x, y); pen.rotate(turn); pen.beginPath(); pen.roundRect(left, top, wide, tall, 0.024); stand(INK.tray); paint(null, INK.trayEdge); pen.beginPath(); pen.roundRect(left + rim, top + rim, wide - 2 * rim, tall - 2 * rim, 0.015); paint(null, INK.trayEdge, line / 3); pen.restore(); };

  const DRAWS: Record<Kind, (x: number, y: number, c: number, s: number, down: boolean) => void> = {
    thali(x, y) { const r = FEAST.thali.radius; round(x, y, r); stand(INK.steel); paint(steel(x, y, r), INK.steelEdge, line * 0.7); round(x, y, r * 0.86); paint(INK.steel, INK.steelEdge, line / 3); round(x, y, r * 0.8); paint(null, INK.steelLow, line / 3); },
    katori(x, y) { const r = FEAST.katori.radius; round(x, y, r); stand(INK.steel); paint(steel(x, y, r), INK.steelEdge, line * 0.7); round(x, y, r * 0.78); paint(INK.steelLow, INK.steelEdge, line / 2); round(x, y + r * 0.1, r * 0.5); paint(INK.steel, INK.steelLow, line / 3); },
    spoon(x, y, c, s) { spoon(x, y, c, s); stand(INK.steel); paint(steel(x, y, SPOON.half), INK.steelEdge, line * 0.7); round(x + SPOON.bowlAt * c, y + SPOON.bowlAt * s, SPOON.bowl * 0.68); paint(INK.steel, INK.steelEdge, line / 3); },
    tumbler(x, y, _c, _s, down) {
      const r = FEAST.tumbler.radius; round(x, y, r); stand(down ? INK.tipped : INK.glass); paint(down ? INK.tipped : INK.glass, INK.glassEdge);
      if (down) { pen.beginPath(); pen.moveTo(x - r / 2, y - r / 2); pen.lineTo(x + r / 2, y + r / 2); pen.moveTo(x + r / 2, y - r / 2); pen.lineTo(x - r / 2, y + r / 2); paint(null, INK.ink, 2 * line); }
      else { round(x, y, r * 0.68); paint(null, INK.glassEdge, line / 2); pen.beginPath(); pen.arc(x, y, r * 0.84, 3.5, 4.6); paint(null, INK.steel, line * 1.5); }
    },
  };
  /** What lies under the outlines: the tray of the small table, or a cloth at each place of a big one. */
  function under(w: Table): void {
    if (w[HEAD.walls]) return;
    if (isSmall(w)) {
      if (w[HEAD.outlines]! < 2) return;
      // The spoon's outline points away across the tray, so the tray lies a quarter turn from it.
      const { tray } = SPEC, j = outlineAt(w, 0), k = outlineAt(w, 1), cos = -w[k + 4]!, sin = w[k + 3]!; sheet(w[j + 1]! - tray.thali * cos, w[j + 2]! - tray.thali * sin, Math.atan2(sin, cos), -tray.width / 2, -tray.height / 2, tray.width, tray.height, 0.012); return;
    }
    const people = Array.from({ length: w[HEAD.outlines]! }, (_, j) => w[outlineAt(w, j)]!).filter((kind) => KINDS[kind - 1] === 'thali').length, { left, top, wide, tall } = LOOK.cloth;
    for (const [x, y, ux, uy] of seats(side, people)) sheet(x, y, Math.atan2(ux, -uy), left, top, wide, tall, 0.014);
  }

  return {
    at: (event) => { const box = canvas.getBoundingClientRect(); return [((event.clientX - box.left) / box.width) * side, ((event.clientY - box.top) / box.height) * side]; },
    draw(w, over) {
      side = w[HEAD.side]!; line = LOOK.line * Math.max(1, 0.6 * side);
      pen.setTransform(dots / side, 0, 0, dots / side, 0, 0); pen.clearRect(0, 0, side, side);
      under(w);
      const done = filled(w), alone = isSmall(w) && done.length === 1;
      done.forEach((is, j) => { const o = outlineAt(w, j), kind = KINDS[w[o]! - 1]!, x = w[o + 1]!, y = w[o + 2]!; if (kind === 'spoon') spoon(x, y, w[o + 3]!, w[o + 4]!); else round(x, y, FEAST[kind].radius); paint(alone ? INK.tray : null, is ? INK.done : INK.outline, line, LOOK.dash); });
      for (let k = 0; k < w[HEAD.walls]!; k++) { const at = wallAt(w, k); pen.lineCap = 'round'; pen.beginPath(); pen.moveTo(w[at]!, w[at + 1]!); pen.lineTo(w[at + 2]!, w[at + 3]!); paint(null, INK.steelEdge, 2 * w[at + 4]!); paint(null, INK.trayEdge, 2 * w[at + 4]! - 2 * line); pen.lineCap = 'butt'; }
      // Tumblers are the tallest, so they are drawn last.
      for (const tall of [false, true]) for (let i = 0; i < w[HEAD.things]!; i++) if (here(w, i) && (kindOf(w, i) === 'tumbler') === tall) { const at = thingAt(i); DRAWS[kindOf(w, i)](w[at + PART.x]!, w[at + PART.y]!, w[at + PART.cos]!, w[at + PART.sin]!, w[at + PART.tipped] === 1); }
      const fx = w[HEAD.finger]!, fy = w[HEAD.finger + 1]!, tip = SPEC.finger.radius; round(fx, fy, tip); stand(INK.finger); paint(INK.finger, INK.finger); round(fx, fy, tip * 0.45); paint(INK.fingerRing, INK.fingerRing);
      over?.(pen, line);
    },
  };
}
