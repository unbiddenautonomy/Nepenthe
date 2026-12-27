// Makes core/course.ts from core/limited.ts: the same world, plus low bars overhead and three numbers of sight. For trials only.
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2]; let t = readFileSync(`${dir}/core/limited.ts`, 'utf8');
const r = (a, b) => { const n = t.split(a).length - 1; if (n !== 1) throw new Error(`${n} times: ${a}`); t = t.replace(a, () => b); };
r('/** The two rules that the exploit', `/** What stands on the course, from left to right, and the underside of the bars, cell by cell: infinite where there is none. */
export interface Thing { front: number; back: number; bar: boolean; size: number }
export const course = { things: [] as Thing[], open: new Uint8Array(cells), roof: new Float32Array(cells).fill(99), roofRise: new Float32Array(cells), roofX: new Float32Array(cells), roofY: new Float32Array(cells).fill(1), sees: true, ramp: false, down: 0, /** Steps in a row that a creature may lie down before the run ends. */ grace: 0, knocked: new Uint8Array(cells), /** Things that let a body through, and how far it went into them, summed over the way it moved. */ soft: false, top: new Float32Array(cells), under: new Float32Array(cells).fill(99), dent: 0, watch: null as null | ((x: Float32Array, y: Float32Array, step: number) => void) };
/** The two rules that the exploit`);
r('if (deep) { layer(brains, at, HIDDEN', `// Sight: how far off the next thing is, how high it stands up, and how far it hangs down. The last two are zero until it is within three lengths.
    const e = I - 3; input[e] = input[e + 1] = input[e + 2] = 0;
    if (course.sees) for (const o of course.things) if (o.back > cx - 0.5 * LENGTH) {
      const far = f32(f32(o.front - cx) / f32(3 * LENGTH)); if (course.ramp) { const near = 1 - Math.max(0, Math.min(1, (o.front - cx) / (1.5 * LENGTH) - 0.25)); if (near > 0) { input[o.bar ? e + 1 : e] = f32(near * 1.5); input[e + 2] = f32(near * o.size); } } else if (far < 1) { input[e] = f32(1 - Math.max(-1, far)); input[o.bar ? e + 2 : e + 1] = f32(o.size); } break;
    }
    if (deep) { layer(brains, at, HIDDEN`);
r('x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;\n', `// The bars: the ground's rule upside down.
        if (c < LAST && ny > course.roof[c]! + course.roofRise[c]! * (place - c)) {
          course.knocked[c] = 1; const X = course.roofX[c]!, Y = course.roofY[c]!, into = f32(f32(u * X) + f32(v * Y));
          if (into > 0) { const along = f32(f32(f32(u * Y) - f32(v * X)) * 0.5); u = f32(along * Y); v = f32(-along * X); nx = f32(x[p]! + f32(DT * u)); ny = f32(y[p]! + f32(DT * v)); place = f32(f32(nx - START) * PER); c = Math.max(0, Math.min(LAST, Math.floor(place))); }
          const over = f32(ny - f32(course.roof[c]! + f32(course.roofRise[c]! * f32(place - c)))); if (over > 0) { const out = f32(over * course.roofY[c]!); nx = f32(nx - f32(out * course.roofX[c]!)); ny = f32(ny - f32(out * course.roofY[c]!)); }
        }
        x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;
`);
r('if (!any) limit.air++;', 'if (course.soft) for (let p = 0; p < P; p++) { const k = Math.max(0, Math.min(LAST, Math.floor((x[p]! - START) * PER))), into = Math.max(0, course.top[k]! - y[p]!) + Math.max(0, y[p]! - course.under[k]!); if (into > 0) course.dent += into * Math.abs(vx[p]!) * DT; }\n      if (!any) limit.air++;');
r('if (!limit.foot[p]) hit = true;', 'if (!limit.foot[p]) { if (course.open[c]) course.knocked[c] = 1; else hit = true; }');
r('if (limit.on && (hit || limit.work > limit.tank))', 'course.down = hit ? course.down + 1 : 0; if (limit.on && (course.down > course.grace || limit.work > limit.tank))');
r('if (after) {', 'if (course.watch) course.watch(x, y, step);\n      if (after) {');
writeFileSync(`${dir}/core/course.ts`, t);
