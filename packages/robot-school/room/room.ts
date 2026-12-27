/** The room: the table, the plans that are weighed, and everything a visitor can change. */
import { episodeOf, type Actor, type Outcome, type Plan } from '../core/episode.ts';
import type { Episode } from '../core/link.ts';
import { has, LESSONS, METHODS, SPEC, STEPS, type Lesson, type Method } from '../core/spec.ts';
import { distances } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';
import { button, el } from './dom.ts';
import { drawFan } from './fan.ts';
import { LOOK } from './look.ts';
import { PACES, Player, type Pace, type Why } from './player.ts';
import { tableView } from './table.ts';
import { actorFor } from './weights.ts';

export const NAMES: Record<Method, string> = { flow: 'Flow matching', diffusion: 'Diffusion', regression: 'Plain regression', planner: 'Planner' };
const LESSON_NAMES: Record<Lesson, string> = { A: 'Thali', B: 'Thali and tumbler', C: 'Thali and spoon', D: 'Full tray' };
const PACE_NAMES: Record<Pace, string> = { slow: 'Slow', live: 'Live', step: 'Step by step' };
/** The settings that a page opens with. The layouts are the test's own, which nothing was taught on. */
const OPENS = { lesson: 'B', layout: 0, method: 'flow', steps: 4, pace: 'slow' } as const;
const [FIRST, END] = SPEC.sets.test, MANY = END - FIRST;
/** What the dial offers. A hundred steps are for the Board alone. */
export const dial = (method: Method): readonly number[] => STEPS[method].filter((k) => k <= 16);

/** One row of choices that a keyboard moves through as one control. */
function choices<T extends string>(name: string, all: readonly T[], label: (one: T) => string, pick: (one: T) => void): { box: HTMLFieldSetElement; show(one: T, enabled?: boolean): void } {
  const inputs = new Map<T, HTMLInputElement>(), labels = all.map((one) => { const input = el('input', { type: 'radio', name, value: one }); input.addEventListener('change', () => pick(one)); inputs.set(one, input); return el('label', {}, input, el('span', {}, label(one))); });
  const box = el('fieldset', { className: 'choices' }, el('legend', {}, name), el('div', {}, ...labels));
  return { box, show(one, enabled = true) { box.disabled = !enabled; inputs.get(one)!.checked = true; } };
}

export interface Probe { world: World; phase: string; move: number; method: Method; steps: number; lesson: Lesson; layout: number; candidates: number; drawn: number; ended: number; last: Outcome | null; ms: number }

export function roomMode(root: HTMLElement): void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let lesson: Lesson = OPENS.lesson, number: number = OPENS.layout, method: Method = OPENS.method, steps: number = OPENS.steps, pace: Pace = OPENS.pace;
  let player: Player | null = null, episode: Episode, asked = 0, rested = 0, drawn = 0, ended = 0, last: Outcome | null = null, thought = { ms: 0, why: 'the episode began' as Why };
  const ready = new Map<Method, Actor>();

  // The page.
  const canvas = el('canvas', { className: 'table' }), says = el('p', { className: 'says' }), described = el('p', { className: 'unseen', id: 'table-now' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The table from above, with the plans that the policy is weighing'); canvas.setAttribute('aria-describedby', 'table-now');
  says.setAttribute('role', 'status');
  const say = (text: string) => { if (says.textContent !== text) says.textContent = text; };
  const methods = choices('Method', METHODS, (m) => NAMES[m], (m) => void change(m, dial(m).includes(steps) ? steps : 4));
  const dials = Object.fromEntries((['flow', 'diffusion'] as const).map((m) => [m, choices(`Steps, ${NAMES[m].toLowerCase()}`, dial(m).map(String), (k) => k, (k) => void change(method, Number(k)))])) as Record<'flow' | 'diffusion', ReturnType<typeof choices<string>>>;
  for (const d of Object.values(dials)) d.box.querySelector('legend')!.textContent = 'Steps';
  const lessons = choices('On the table', LESSONS, (l) => LESSON_NAMES[l], (l) => { lesson = l; begin(); });
  const paces = choices('Thinking pace', PACES, (p) => PACE_NAMES[p], (p) => { pace = p; if (player) { player.pace = p; player.hold = calm.matches ? 0 : LOOK.hold; } refresh(); wake(); });
  const scrub = el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1' }), scrubSays = el('output'), go = button('Carry it out', () => { player?.go(); refresh(); wake(); });
  scrub.id = 'scrub'; scrub.addEventListener('input', () => { tellScrub(); draw(); });
  const stepper = el('div', { className: 'stepper' }, el('label', { htmlFor: 'scrub' }, 'From noise to a plan'), scrub, scrubSays, go);
  const which = el('input', { type: 'number', min: '1', max: String(MANY), inputMode: 'numeric' }); which.id = 'layout'; which.addEventListener('change', () => { number = Math.min(MANY, Math.max(1, Math.round(Number(which.value)) || 1)) - 1; begin(); });
  const layoutRow = el('div', { className: 'layout' }, el('label', { htmlFor: 'layout' }, `Layout, 1 to ${MANY}`), el('div', { className: 'row' }, which, button('Again', () => begin()), button('Next', () => { number = (number + 1) % MANY; begin(); })));
  root.append(el('main', { className: 'room' }, el('section', { className: 'stage' }, canvas, says, described), el('section', { className: 'controls', ariaLabel: 'Controls' }, el('h1', {}, 'Robot school'), methods.box, dials.flow.box, dials.diffusion.box, paces.box, stepper, lessons.box, layoutRow)));

  const view = tableView(canvas);
  /** Puts every control where the room is. */
  function refresh(): void {
    methods.show(method); lessons.show(lesson); paces.show(pace); which.value = String(number + 1);
    const learned = method === 'diffusion' ? 'diffusion' : 'flow', stepping = method === 'flow' || method === 'diffusion';
    dials.flow.box.hidden = learned !== 'flow'; dials.diffusion.box.hidden = learned !== 'diffusion'; dials[learned].show(String(dial(learned).includes(steps) ? steps : 4), stepping);
    stepper.hidden = pace !== 'step'; scrub.disabled = !stepping; go.disabled = !player || player.phase !== 'thinking';
    if (pace === 'step') tellScrub();
  }
  function tellScrub(): void { const all = method === 'flow' || method === 'diffusion' ? steps : 0, at = Number(scrub.value) * all; scrubSays.textContent = !all ? 'This method writes its plan in one go.' : at === 0 ? 'Pure noise' : at >= all ? `Finished, after ${all} ${all === 1 ? 'step' : 'steps'}` : `Step ${Math.ceil(at)} of ${all}`; }
  const far = (d: number) => (d < 0.02 ? 'in place' : `${Math.round(100 * d)} hundredths of the table away`);
  function describe(w: World): void {
    const d = distances(w), parts = [`Move ${player!.run.move} of ${SPEC.time.moves}.`, `The thali is ${far(d.thali)}.`];
    if (has(lesson, 'spoon')) parts.push(`The spoon is ${far(d.spoon)}.`);
    if (w[AT.tumbler]) parts.push(w[AT.tipped] ? 'The tumbler has tipped over.' : 'A tumbler stands on the table.');
    described.textContent = parts.join(' ');
  }

  // An episode.
  const told = {
    now: () => performance.now(),
    onPlan(_plan: Plan, why: Why, ms: number) { thought = { ms, why }; if (pace === 'step') { scrub.value = '1'; refresh(); } if (player) describe(player.run.world); },
    onEnd(outcome: Outcome) {
      last = outcome; ended++; rested = 0;
      say(outcome.success ? `${NAMES[player!.run.method]}: everything in place at move ${outcome.moves}.` : outcome.tipped ? `${NAMES[player!.run.method]}: it tipped the tumbler at move ${outcome.moves}.` : `${NAMES[player!.run.method]}: out of time after ${outcome.moves} moves.`);
      describe(player!.run.world); refresh();
    },
  };
  async function fetchFor(m: Method): Promise<boolean> {
    if (ready.has(m)) return true;
    say(`Fetching the network for ${NAMES[m].toLowerCase()}.`);
    try { ready.set(m, await actorFor(m)); return true; } catch (e) { say(`${(e as Error).message} Choose it again to try once more.`); return false; }
  }
  const candidates = () => ([...ready.values()].every((a) => !('fast' in a) || a.fast) ? SPEC.policy.candidates : 10);
  async function begin(): Promise<void> {
    const mine = ++asked; refresh();
    if (!await fetchFor(method) || mine !== asked) return;
    episode = episodeOf({ lesson, layout: FIRST + number, method, steps }); player = null;
    player = new Player(episode, (m) => ready.get(m)!, pace, calm.matches ? 0 : LOOK.hold, candidates(), told);
    rested = 0; say(`Layout ${number + 1}. ${NAMES[method]}.`); describe(player.run.world); refresh(); wake();
  }
  /** Another method, or another number of steps, from the next move on. */
  async function change(m: Method, k: number): Promise<void> {
    const mine = ++asked;
    if (!await fetchFor(m) || mine !== asked) { refresh(); return; }
    method = m; steps = k;
    if (player && player.phase !== 'over') { episode.switches.push({ move: player.run.move, method, steps }); if (player.phase === 'thinking') player.again(false); say(`${NAMES[method]} takes over at move ${player.run.move}.`); refresh(); wake(); } else void begin();
  }

  // Time. Nothing runs while the page is hidden, or while nothing on it changes.
  let running = 0, before = 0;
  function frame(now: number): void {
    running = 0; const ms = before ? now - before : 0; before = now;
    if (!player || document.hidden) return;
    if (player.phase === 'over') { rested += ms; if (pace !== 'step' && rested > (last?.success ? LOOK.after : LOOK.afterMiss)) { number = (number + 1) % MANY; void begin(); return; } } else player.tick(ms);
    draw();
    if (!player.waits || (player.phase === 'over' && pace !== 'step')) running = requestAnimationFrame(frame);
  }
  function wake(): void { if (!running) { before = 0; running = requestAnimationFrame(frame); } }
  function draw(): void {
    if (!player) return;
    const { run, origin, phase } = player, w = player.shown, plan = run.plan;
    view.draw(w, plan && phase !== 'over' ? (pen) => drawFan(pen, { plan, steps: run.steps, carries: run.episode.carries, formed: pace === 'step' && phase === 'thinking' && player!.waits ? Number(scrub.value) : player!.formed, carried: player!.carried, x: origin[0], y: origin[1] }) : undefined);
    drawn++;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  new ResizeObserver(() => draw()).observe(canvas);
  calm.addEventListener('change', () => { if (player) player.hold = calm.matches ? 0 : LOOK.hold; });
  Object.defineProperty(globalThis, 'robotSchool', { configurable: true, get: (): Probe | null => player && { world: player.run.world.slice(), phase: player.phase, move: player.run.move, method: player.run.method, steps: player.run.steps, lesson, layout: episode.layout, candidates: player.run.plan?.fan ? player.run.plan.fan.length / SPEC.policy.outputs / (player.run.steps + 1) : 1, drawn, ended, last, ms: thought.ms } });
  void begin();
}
