/**
 * The recorded floor: a few whole episodes with their plans, for when the room must run without its networks. The table
 * still moves by its own physics. Only the plans come from the file: the one that was carried out to the bit, and
 * twelve of the ones that were weighed in 12 bits a number. The noise that they grew from is worked out again.
 */
import { fromNet } from './observe.ts';
import type { Actor, Plan, PlanKey } from './episode.ts';
import { readLink, type Episode } from './link.ts';
import { candidateKey, noiseAt } from './rng.ts';
import { SPEC, SPEC_HASH, type Method } from './spec.ts';
import type { World } from './world.ts';

export const KEPT = 12;
const { outputs } = SPEC.policy, LOW = -0.5, WIDE = 2, PARTS = 4095, MARK = 'RSF1';
/** One episode: its link, how it ended, the move that each of its plans was made at, and a 1 for each plan whose fan was kept. */
export interface FloorEpisode { link: string; fingerprint: string; steps: number; plans: number[]; fans: string }
interface Head { v: 1; spec: string; recorded: string; episodes: FloorEpisode[] }
export interface Floor { recorded: string; episodes: { episode: Episode; fingerprint: string; actor: Actor }[] }

const packed = (steps: number, fan: boolean) => 4 * outputs + (fan ? Math.ceil((1.5 * steps * KEPT * outputs)) : 0);
/** Where each plan of an episode begins, from the episode's own beginning, and last where the episode ends. */
const places = (e: FloorEpisode): number[] => { const at = [0]; for (const f of e.fans) at.push(at.at(-1)! + packed(e.steps, f === '1')); return at; }, sizeOf = (e: FloorEpisode) => places(e).at(-1)!;

export function writeFloor(recorded: string, episodes: readonly { about: Omit<FloorEpisode, 'plans' | 'fans'>; plans: readonly { move: number; plan: Plan; candidates: number }[] }[]): Uint8Array {
  const head: Head = { v: 1, spec: SPEC_HASH, recorded, episodes: episodes.map(({ about, plans }) => ({ ...about, plans: plans.map((p) => p.move), fans: plans.map((p) => (p.plan.fan ? 1 : 0)).join('') })) };
  let text = JSON.stringify(head); while (text.length % 4) text += ' ';
  const file = new Uint8Array(8 + text.length + head.episodes.reduce((sum, e) => sum + sizeOf(e), 0)), view = new DataView(file.buffer);
  for (let i = 0; i < 4; i++) file[i] = MARK.charCodeAt(i);
  view.setUint32(4, text.length, true); for (let i = 0; i < text.length; i++) file[8 + i] = text.charCodeAt(i);
  let at = 8 + text.length;
  episodes.forEach(({ about, plans }) => plans.forEach(({ plan, candidates }) => {
    const end = at + packed(about.steps, !!plan.fan); for (const v of plan.moves) { view.setFloat32(at, v, true); at += 4; }
    if (plan.fan) { let n = 0; for (let k = 1; k <= about.steps; k++) for (let c = 0; c < KEPT; c++) for (let j = 0; j < outputs; j++, n++) {
      const v = Math.min(PARTS, Math.max(0, Math.round(((plan.fan[(k * candidates + c) * outputs + j]! - LOW) / WIDE) * PARTS))), o = at + 3 * (n >> 1);
      if (n & 1) { file[o + 1] = file[o + 1]! | (v >> 8); file[o + 2] = v & 255; } else { file[o] = v >> 4; file[o + 1] = (v & 15) << 4; }
    } }
    at = end;
  }));
  return file;
}

/** One recorded episode's plans, as something the player can ask. */
function actorOf(view: DataView, method: Method, about: FloorEpisode, from: number): Actor {
  const starts = places(about);
  return { method, plan(_before: World, now: World, key: PlanKey): Plan {
    const which = about.plans.indexOf(key.move); if (which < 0) throw new Error('This recording has no plan for that move.');
    const at = from + starts[which]!, moves = Float32Array.from({ length: outputs }, (_, j) => view.getFloat32(at + 4 * j, true));
    if (about.fans[which] !== '1' || key.candidates === 1) return { moves };
    const fan = new Float32Array((about.steps + 1) * KEPT * outputs), noise = new Float32Array(outputs);
    for (let c = 0; c < KEPT; c++) { const k = candidateKey(key.seed, key.move, c); for (let j = 0; j < outputs; j++) noise[j] = noiseAt(k, j); fromNet(now, noise, fan, c * outputs); }
    for (let n = 0; n < about.steps * KEPT * outputs; n++) { const o = at + 4 * outputs + 3 * (n >> 1), v = n & 1 ? ((view.getUint8(o + 1) & 15) << 8) | view.getUint8(o + 2) : (view.getUint8(o) << 4) | (view.getUint8(o + 1) >> 4); fan[KEPT * outputs + n] = LOW + (WIDE * v) / PARTS; }
    return { moves, fan };
  } };
}
export function readFloor(file: Uint8Array): Floor {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), no = (why: string) => new Error(`The recorded episodes cannot be played: ${why}.`);
  if (file.length < 8 || String.fromCharCode(...file.subarray(0, 4)) !== MARK) throw no('the file does not begin like one');
  const size = view.getUint32(4, true); if (8 + size > file.length) throw no('the file was cut short');
  let text = ''; for (const b of file.subarray(8, 8 + size)) text += String.fromCharCode(b);
  const head = JSON.parse(text) as Head; if (head.v !== 1 || head.spec !== SPEC_HASH) throw no('they were made for a table with other rules');
  let at = 8 + size;
  const episodes = head.episodes.map((about) => { const read = readLink(about.link); if (!read.ok) throw no(read.says); const actor = actorOf(view, read.episode.method, about, at); at += sizeOf(about); return { episode: read.episode, fingerprint: about.fingerprint, actor }; });
  if (at !== file.length) throw no('the file is not as long as it says');
  return { recorded: head.recorded, episodes };
}
