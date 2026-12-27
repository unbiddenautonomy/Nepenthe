// Makes core/limited.ts from core/sim.ts: the same world, plus food, falls and a gravity that can be set. For trials only.
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2]; let t = readFileSync(`${dir}/core/sim.ts`, 'utf8');
const r = (a, b) => { const n = t.split(a).length - 1; if (n !== 1) throw new Error(`${n} times: ${a}`); t = t.replace(a, () => b); };
r('fall: FALL, push: PUSH', 'push: PUSH');
r('/** The two rules that', `let FALL = STEP.fall;
export const setGravity = (g: number): void => { FALL = f32(dt * g); };
/** What a run is held to, and what it did. \`start\` before each run. */
export const limit = { on: false, tank: Infinity, foot: new Uint8Array(16), work: 0, air: 0, other: 0, dead: -1, at: 0, start() { this.work = this.air = this.other = 0; this.dead = -1; } };
/** The two rules that`);
r('target = Float32Array.from(REST);', 'target = Float32Array.from(REST), was = Float32Array.from(REST);');
r('const s = strung[m]!, now =', 'const s = strung[m]!; was[s] = f32(REST[s]! + f32(REACH[s]! * pull[m]!)); const now =');
r('const force = f32(', 'if (MUSCLE[s]! >= 0) { const t0 = was[s]!, t1 = target[s]!, given = stiffness * (t0 - t1) * (long - (t0 + t1) / 2); if (given > 0) limit.work += given; }\n        const force = f32(');
r('for (let p = 0; p < P; p++) {\n        let u =', 'let any = false, hit = false;\n      for (let p = 0; p < P; p++) {\n        let u =');
r('x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;\n      }', `x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;
        if (ny - (height[c]! + rise[c]! * (place - c)) < 0.002) { any = true; if (!limit.foot[p]) hit = true; }
      }
      if (!any) limit.air++; if (hit) limit.other++;
      if (limit.on && (hit || limit.work > limit.tank)) { limit.dead = step; let sum = 0; for (let p = 0; p < P; p++) sum += x[p]!; limit.at = (sum / P - frame.startX) / LENGTH; break; }`);
writeFileSync(`${dir}/core/limited.ts`, t);
