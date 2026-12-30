/** `?bench`: how fast this device plans, and whether it plays the same episodes as the machine that built the room. */
import { start } from '../core/layout.ts';
import { sameEpisodes, sameWord } from '../core/same.ts';
import { checkingLayouts, METHODS, SPEC, type Method } from '../core/spec.ts';
import { play, type Actor, type Outcome } from '../core/episode.ts';
import { bigWord } from '../core/feast/run.ts';
import recordedBig from '../golden/big.json';
import recorded from '../golden/policies.json';
import { button, el } from './dom.ts';
import { actorFor, driverFor, type Learned } from './weights.ts';

export interface Speed { method: Learned; steps: number; candidates: number; ms: number; slowest: number }
export interface BenchResult { device: string; cores: number; fast: boolean; speeds: Speed[]; same: Record<Method, boolean>; done: boolean }
const NAMES: Record<Method, string> = { flow: 'Flow matching', diffusion: 'Diffusion', regression: 'Plain regression', planner: 'The planner' };
const WANTED: readonly [Learned, number, number][] = [['flow', 4, 1], ['flow', 1, 30], ['flow', 2, 30], ['flow', 4, 30], ['flow', 8, 30], ['diffusion', 16, 30], ['regression', 1, 1]];
const rest = () => new Promise((go) => setTimeout(go));

/** The middle and the slowest of 15 goes. A go is as many plans as last long enough for a browser's coarse clock. */
async function speedOf(actor: Actor, steps: number, candidates: number): Promise<{ ms: number; slowest: number }> {
  const tables = checkingLayouts('D', 8).map((layout) => start('D', layout)), plan = (i: number) => { const w = tables[i % 8]!; actor.plan(w, w, { seed: i, move: 0, steps, candidates }); };
  let many = 1;
  for (;; many *= 2) { const began = performance.now(); for (let i = 0; i < many; i++) plan(i); if (performance.now() - began > 20 || many >= 512) break; }
  const goes: number[] = [];
  for (let g = 0; g < 15; g++) { await rest(); const began = performance.now(); for (let i = 0; i < many; i++) plan(i); goes.push((performance.now() - began) / many); }
  goes.sort((a, b) => a - b);
  return { ms: goes[7]!, slowest: goes[14]! };
}

export async function benchMode(root: HTMLElement): Promise<void> {
  const says = el('p', { className: 'says' }, 'Measuring. Keep this page in front for about a minute.'), speeds = el('tbody'), same = el('ul'), result: BenchResult = { device: navigator.userAgent, cores: navigator.hardwareConcurrency, fast: true, speeds: [], same: {} as Record<Method, boolean>, done: false };
  says.setAttribute('role', 'status');
  const asText = () => [`Robot school bench. ${result.device}, ${result.cores} cores. ${result.fast ? 'Fast' : 'Plain'} arithmetic.`, ...result.speeds.map((s) => `${NAMES[s.method]}, ${s.steps} steps, ${s.candidates} candidates: ${s.ms.toFixed(2)} ms, slowest ${s.slowest.toFixed(2)}`), ...METHODS.map((m) => `${NAMES[m]}: ${result.same[m] ? 'the same twenty episodes' : 'DIFFERENT episodes'}`)].join('\n');
  const copy = button('Copy the results', () => void navigator.clipboard.writeText(asText()).then(() => { copy.textContent = 'Copied'; }, () => { copy.replaceWith(el('pre', {}, asText())); }));
  copy.disabled = true;
  root.append(el('main', { className: 'bench' }, el('h1', {}, 'How fast is this device?'), says,
    el('table', {}, el('thead', {}, el('tr', {}, ...['Method', 'Steps', 'Candidates', 'One plan', 'Slowest'].map((t) => el('th', { scope: 'col' }, t)))), speeds), el('h2', {}, 'Does it play the same episodes?'), same, copy));
  Object.assign(globalThis, { robotSchool: { bench: result } });
  try {
    for (const [method, steps, candidates] of WANTED) {
      const actor = await actorFor(method); result.fast &&= actor.fast;
      const speed = { method, steps, candidates, ...await speedOf(actor, steps, candidates) }; result.speeds.push(speed);
      speeds.append(el('tr', {}, ...[NAMES[method], String(method === 'regression' ? 'none' : steps), String(candidates), `${speed.ms.toFixed(1)} ms`, `${speed.slowest.toFixed(1)} ms`].map((t) => el('td', {}, t))));
    }
    for (const method of METHODS) {
      const actor = await actorFor(method), line = el('li', {}, `${NAMES[method]}: playing twenty episodes`); same.append(line); await rest();
      const ends: Outcome[] = []; for (const e of sameEpisodes(method)) { ends.push(play(e, actor)); await rest(); }
      line.textContent = `${NAMES[method]}: playing nine more on big tables and puzzles`; const big = await bigWord(await driverFor(method, true), rest);
      result.same[method] = recorded[method] === sameWord(ends) && recordedBig[method] === big;
      line.textContent = `${NAMES[method]}: ${result.same[method] ? 'the same episodes, to the last bit' : 'different episodes. That is a bug, and worth telling us'}`;
    }
  } catch (e) { says.textContent = `The measuring stopped. ${(e as Error).message}`; return; }
  const four = result.speeds.find((s) => s.steps === 4 && s.candidates === 30)!, whole = 1000 * SPEC.time.dt * SPEC.time.stepsPerMove;
  says.textContent = `Weighing thirty plans takes ${four.ms.toFixed(1)} thousandths of a second here. ${four.ms < 0.4 * whole ? 'That is quick enough to plan again on every move, ten times a second.' : 'That is slow enough that this device should draw fewer candidates.'} ${result.fast ? 'It uses the fast arithmetic.' : 'It uses the plain arithmetic, because this browser or this page does not allow the fast one.'}`;
  result.done = true; copy.disabled = false;
}
