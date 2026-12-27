/** Draws the table from the world's own numbers, on a plain 2D canvas. */
import { SPOON, RADIUS } from '../core/shapes.ts';
import { SPEC } from '../core/spec.ts';
import { spoonDone, thaliDone } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';
import { INK, LOOK } from './look.ts';

export interface TableView {
  /** Draws a frame. `over` draws on top, in table widths. */
  draw(world: World, over?: (pen: CanvasRenderingContext2D) => void): void;
  /** A pointer's place in table widths, which may be off the table. */
  at(event: { clientX: number; clientY: number }): [number, number];
}

export function tableView(canvas: HTMLCanvasElement): TableView {
  const pen = canvas.getContext('2d')!;
  let side = 0;
  const fit = () => { side = Math.max(1, Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1))); if (canvas.width !== side) canvas.width = canvas.height = side; };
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
  const paint = (fill: string | CanvasGradient | null, edge: string, wide: number = LOOK.line, dash: readonly number[] = []) => { if (fill) { pen.fillStyle = fill; pen.fill(); } pen.setLineDash(dash as number[]); pen.lineWidth = wide; pen.strokeStyle = edge; pen.stroke(); pen.setLineDash([]); };
  /** Fills the path with a colour that throws a soft shadow, so that a thing stands on the table and an outline does not. */
  const stand = (fill: string) => { pen.save(); pen.shadowColor = INK.shade; pen.shadowBlur = LOOK.shadow.soft * side; pen.shadowOffsetY = LOOK.shadow.down * side; pen.fillStyle = fill; pen.fill(); pen.restore(); };
  /** Brushed steel, lit from the top left. */
  const steel = (x: number, y: number, r: number) => { const g = pen.createLinearGradient(x - r * 0.7, y - r, x + r * 0.7, y + r); g.addColorStop(0, INK.steel); g.addColorStop(0.45, INK.steelLow); g.addColorStop(0.6, INK.steel); g.addColorStop(1, INK.steelLow); return g; };

  return {
    at: (event) => { const box = canvas.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]; },
    draw(w, over) {
      pen.setTransform(side, 0, 0, side, 0, 0); pen.clearRect(0, 0, 1, 1);
      const { tray } = SPEC, two = w[AT.spoon] === 1, gx = w[AT.thaliGoal]!, gy = w[AT.thaliGoal + 1]!, ready = (is: boolean) => (is ? INK.done : INK.outline);
      if (two) {
        // The spoon's outline points away across the tray, so the tray lies a quarter turn from it.
        const cos = -w[AT.spoonGoal + 3]!, sin = w[AT.spoonGoal + 2]!, cx = gx - tray.thali * cos, cy = gy - tray.thali * sin;
        pen.save(); pen.translate(cx, cy); pen.rotate(Math.atan2(sin, cos)); pen.beginPath(); pen.roundRect(-tray.width / 2, -tray.height / 2, tray.width, tray.height, 0.024); stand(INK.tray); paint(null, INK.trayEdge);
        const rim = 0.012; pen.beginPath(); pen.roundRect(rim - tray.width / 2, rim - tray.height / 2, tray.width - 2 * rim, tray.height - 2 * rim, 0.015); paint(null, INK.trayEdge, LOOK.line / 3); pen.restore();
        spoon(w[AT.spoonGoal]!, w[AT.spoonGoal + 1]!, w[AT.spoonGoal + 2]!, w[AT.spoonGoal + 3]!); paint(null, ready(spoonDone(w)), LOOK.line, LOOK.dash);
      }
      round(gx, gy, RADIUS.thali); paint(two ? null : INK.tray, ready(thaliDone(w)), LOOK.line, LOOK.dash);
      if (w[AT.thali] === 1) {
        const x = w[AT.thali + 1]!, y = w[AT.thali + 2]!, r = RADIUS.thali;
        round(x, y, r); stand(INK.steel); paint(steel(x, y, r), INK.steelEdge, LOOK.line * 0.7); round(x, y, r * 0.86); paint(INK.steel, INK.steelEdge, LOOK.line / 3); round(x, y, r * 0.8); paint(null, INK.steelLow, LOOK.line / 3);
      }
      if (two) { const x = w[AT.spoon + 1]!, y = w[AT.spoon + 2]!, c = w[AT.spoon + 3]!, s = w[AT.spoon + 4]!; spoon(x, y, c, s); stand(INK.steel); paint(steel(x, y, SPOON.half), INK.steelEdge, LOOK.line * 0.7); round(x + SPOON.bowlAt * c, y + SPOON.bowlAt * s, SPOON.bowl * 0.68); paint(INK.steel, INK.steelEdge, LOOK.line / 3); }
      if (w[AT.tumbler] === 1) {
        const x = w[AT.tumbler + 1]!, y = w[AT.tumbler + 2]!, r = RADIUS.tumbler, down = w[AT.tipped] === 1;
        round(x, y, r); stand(down ? INK.tipped : INK.glass); paint(down ? INK.tipped : INK.glass, INK.glassEdge);
        if (down) { pen.beginPath(); pen.moveTo(x - r / 2, y - r / 2); pen.lineTo(x + r / 2, y + r / 2); pen.moveTo(x + r / 2, y - r / 2); pen.lineTo(x - r / 2, y + r / 2); paint(null, INK.ink, 2 * LOOK.line); }
        else { round(x, y, r * 0.68); paint(null, INK.glassEdge, LOOK.line / 2); pen.beginPath(); pen.arc(x, y, r * 0.84, 3.5, 4.6); paint(null, INK.steel, LOOK.line * 1.5); }
      }
      const fx = w[AT.finger]!, fy = w[AT.finger + 1]!; round(fx, fy, RADIUS.finger); stand(INK.finger); paint(INK.finger, INK.finger); round(fx, fy, RADIUS.finger * 0.45); paint(INK.fingerRing, INK.fingerRing);
      over?.(pen);
    },
  };
}
