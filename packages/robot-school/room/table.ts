/** Draws the table from the world's own numbers, on a plain 2D canvas. */
import { SPOON, RADIUS } from '../core/shapes.ts';
import { SPEC } from '../core/spec.ts';
import { spoonDone, thaliDone } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';
import { LOOK } from './look.ts';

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
  const paint = (fill: string | null, edge: string, wide: number = LOOK.line, dash: readonly number[] = []) => { if (fill) { pen.fillStyle = fill; pen.fill(); } pen.setLineDash(dash as number[]); pen.lineWidth = wide; pen.strokeStyle = edge; pen.stroke(); pen.setLineDash([]); };

  return {
    at: (event) => { const box = canvas.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]; },
    draw(w, over) {
      pen.setTransform(side, 0, 0, side, 0, 0);
      pen.fillStyle = LOOK.table; pen.fillRect(0, 0, 1, 1);
      const { tray } = SPEC, two = w[AT.spoon] === 1, gx = w[AT.thaliGoal]!, gy = w[AT.thaliGoal + 1]!;
      if (two) {
        // The spoon's outline points away across the tray, so the tray lies a quarter turn from it.
        const cos = -w[AT.spoonGoal + 3]!, sin = w[AT.spoonGoal + 2]!, cx = gx - tray.thali * cos, cy = gy - tray.thali * sin;
        pen.save(); pen.translate(cx, cy); pen.rotate(Math.atan2(sin, cos)); pen.beginPath(); pen.roundRect(-tray.width / 2, -tray.height / 2, tray.width, tray.height, 0.02); paint(LOOK.tray, LOOK.trayEdge); pen.restore();
        spoon(w[AT.spoonGoal]!, w[AT.spoonGoal + 1]!, w[AT.spoonGoal + 2]!, w[AT.spoonGoal + 3]!); paint(null, spoonDone(w) ? LOOK.done : LOOK.outline, LOOK.line, LOOK.dash);
      }
      round(gx, gy, RADIUS.thali); paint(two ? null : LOOK.tray, thaliDone(w) ? LOOK.done : LOOK.outline, LOOK.line, LOOK.dash);
      if (w[AT.thali] === 1) { round(w[AT.thali + 1]!, w[AT.thali + 2]!, RADIUS.thali); paint(LOOK.thali, LOOK.thaliEdge); round(w[AT.thali + 1]!, w[AT.thali + 2]!, RADIUS.thali * 0.84); paint(null, LOOK.thaliEdge, LOOK.line / 2); }
      if (two) { spoon(w[AT.spoon + 1]!, w[AT.spoon + 2]!, w[AT.spoon + 3]!, w[AT.spoon + 4]!); paint(LOOK.spoon, LOOK.spoonEdge); }
      if (w[AT.tumbler] === 1) {
        const x = w[AT.tumbler + 1]!, y = w[AT.tumbler + 2]!, r = RADIUS.tumbler;
        round(x, y, r); paint(w[AT.tipped] ? LOOK.tipped : LOOK.tumbler, LOOK.tumblerEdge);
        if (w[AT.tipped]) { pen.beginPath(); pen.moveTo(x - r / 2, y - r / 2); pen.lineTo(x + r / 2, y + r / 2); pen.moveTo(x + r / 2, y - r / 2); pen.lineTo(x - r / 2, y + r / 2); paint(null, LOOK.ink, 2 * LOOK.line); } else { round(x, y, r * 0.66); paint(null, LOOK.tumblerEdge, LOOK.line / 2); }
      }
      round(w[AT.finger]!, w[AT.finger + 1]!, RADIUS.finger); paint(LOOK.finger, LOOK.finger);
      over?.(pen);
    },
  };
}
