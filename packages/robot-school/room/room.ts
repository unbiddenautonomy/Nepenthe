/** The room: the table, the plans that are weighed, and everything a visitor can change. */
import { inPlace, tipped, farFrom, filled } from '../core/feast/task.ts';
import { FEAST_NAMES, isBig, isRiddle, isSmall, limitOf, RIDDLE_NAMES, spareOf, takeAway, type Outcome, type Problem } from '../core/feast/game.ts';
import { deeds, MOST_CHANGES, readLink, writeLink } from '../core/feast/link.ts';
import { COMMITS, episodeOf, OPENING, type Driver, type Episode, type Plan } from '../core/feast/run.ts';
import { HEAD, here, kindOf, type Table } from '../core/feast/world.ts';
import type { ToProject } from '../../../src/lib/messages.ts';
import { LESSONS, METHODS, SPEC, STEPS, type Method } from '../core/spec.ts';
import { button, el } from './dom.ts';
import { dress } from './dress.ts';
import { drawFan } from './fan.ts';
import { full, inTheWay, lift, putDown, under, withHeld, write, type Held } from './hand.ts';
import { LOOK } from './look.ts';
import { ASKS, KIND_NAMES, NAMES, PROBLEM_NAMES } from './names.ts';
import { openPanels } from './panels/index.ts';
import { PACES, Player, type Pace, type Why } from './player.ts';
import type { Recording } from './recorded.ts';
import type { Setting } from './setting.ts';
import { readControl, type Line } from './site.ts';
import { tableView } from './table.ts';
import { actorFor, driverFor } from './weights.ts';

const PACE_NAMES: Record<Pace, string> = { slow: 'Slow', live: 'Live', fast: 'Fast', step: 'Step by step' };
/** The settings that a page opens with. The layouts are the test's own, which nothing was taught on. */
const OPENS = { problem: 'D', layout: 0, method: 'flow', ...OPENING } as const;
const [FIRST, END] = SPEC.sets.test, MANY = END - FIRST;
/** What the dial offers. A hundred steps are for the Board alone. */
export const dial = (method: Method): readonly number[] => STEPS[method].filter((k) => k <= 16);

/** How many plans were weighed at the last look. */
const manyIn = ({ look, run }: Player): number => (look?.plan.fan ? look.plan.fan.length / SPEC.policy.outputs / (run.steps + 1) : 1);

/** One row of choices that a keyboard moves through as one control. */
function choices<T extends string>(name: string, all: readonly T[], label: (one: T) => string, pick: (one: T) => void): { box: HTMLFieldSetElement; show(one: T | null, enabled?: boolean): void } {
  const inputs = new Map<T, HTMLInputElement>(), labels = all.map((one) => { const input = el('input', { type: 'radio', name, value: one }); input.addEventListener('change', () => pick(one)); inputs.set(one, input); return el('label', {}, input, el('span', {}, label(one))); });
  const box = el('fieldset', { className: 'choices' }, el('legend', {}, name), el('div', {}, ...labels));
  return { box, show(one, enabled = true) { box.disabled = !enabled; for (const [each, input] of inputs) input.checked = each === one; } };
}

export interface Probe { world: Table; phase: string; move: number; method: Method; steps: number; carries: number; problem: Problem; layout: number; candidates: number; drawn: number; ended: number; last: Outcome | null; ms: number; why: Why; changes: number; link: string }

/** With a `floor`, everything plays from a recording: no network is fetched, and a picker takes the place of a hand on the table. */
export function roomMode(root: HTMLElement, setting: Setting, floor: Recording | null, { signals, listen }: Line): void {
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  /** `calm`: the visitor wants less motion, which their device or the site says. `resting`: the site has the room wait. */
  let calm = less.matches, resting = false;
  let problem: Problem = OPENS.problem, layout: number = FIRST + OPENS.layout, method: Method = OPENS.method, steps: number = OPENS.steps, carries: number = OPENS.carries, pace: Pace = setting.thinking, paced = false;
  /** How many layouts there are to pick from, and how many plans are drawn. */
  const many = floor ? new Set(floor.episodes.map((e) => e.episode.layout)).size : MANY, weighed = setting.candidates[matchMedia(`(max-width: ${LOOK.phone}px)`).matches ? 'phone' : 'laptop'];
  let player: Player | null = null, episode: Episode, held: Held | null = null, asked = 0, rested = 0, drawn = 0, ended = 0, last: Outcome | null = null, thought = { ms: 0, why: 'the episode began' as Why };
  /** The visitor leads the fingertip, and where to. No policy is asked then, and nothing is picked up. */
  let mine = false, lead: [number, number] | null = null;
  const visitor: Driver = { method: 'planner', plan: (_before, now) => { const [x, y] = lead ?? [now[HEAD.finger]!, now[HEAD.finger + 1]!]; return { moves: Float64Array.from({ length: SPEC.policy.outputs }, (_, k) => (k % 2 ? y : x)) }; } };
  const nameNow = () => (mine ? 'You' : NAMES[player!.run.method]);
  /** Whoever has arrived, by method, and by whether it was taught on the big tables. */
  const ready = new Map<string, Driver>(), nameOf = (m: Method, p: Problem) => (isBig(p) ? `feast-${m}` : m);

  // The page.
  const canvas = el('canvas', { className: 'table' }), says = el('p', { className: 'says' }), described = el('p', { className: 'unseen', id: 'table-now' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The table from above, with the plans that the policy is weighing'); canvas.setAttribute('aria-describedby', 'table-now');
  says.setAttribute('role', 'status');
  const say = (text: string) => { if (says.textContent !== text) says.textContent = text; };
  const methods = choices('Method', METHODS, (m) => NAMES[m], (m) => void change(m, dial(m).includes(steps) ? steps : 4));
  const dials = Object.fromEntries((['flow', 'diffusion'] as const).map((m) => [m, choices(`Steps, ${NAMES[m].toLowerCase()}`, dial(m).map(String), (k) => k, (k) => void change(method, Number(k)))])) as Record<'flow' | 'diffusion', ReturnType<typeof choices<string>>>;
  for (const d of Object.values(dials)) d.box.querySelector('legend')!.textContent = 'Steps';
  // How long it commits belongs to the whole episode, so another choice plays the layout again.
  const commits = choices('Moves before it plans again', COMMITS.map(String), (k) => k, (k) => { carries = Number(k); void begin(); });
  /** Brings the table into view. On a phone the choices are a long way below it. */
  const look = () => canvas.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  /** A tap on a problem shows it. Somebody who goes through them with the arrow keys stays where they are. */
  const pick = (p: Problem) => { problem = p; if (!document.activeElement?.matches(':focus-visible')) look(); void begin(); };
  const problems = choices<Problem>('On the table', floor ? LESSONS : [...LESSONS, ...FEAST_NAMES], (p: Problem) => PROBLEM_NAMES[p], pick);
  const riddles = choices<Problem>('Or a puzzle', RIDDLE_NAMES, (p: Problem) => PROBLEM_NAMES[p], pick);
  const paces = choices('Thinking pace', PACES, (p) => PACE_NAMES[p], (p) => { paced = true; pace = p; if (player) { player.pace = p; player.hold = calm ? 0 : LOOK.hold; } refresh(); wake(); });
  const scrub = el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1' }), scrubSays = el('output'), go = button('Carry it out', () => { player?.go(); refresh(); wake(); });
  scrub.id = 'scrub'; scrub.addEventListener('input', () => { tellScrub(); draw(); });
  const stepper = el('div', { className: 'stepper' }, el('label', { htmlFor: 'scrub' }, 'From noise to a plan'), scrub, scrubSays, go);
  const which = el('input', { type: 'number', min: '1', max: String(many), inputMode: 'numeric' }); which.id = 'layout'; which.addEventListener('change', () => { layout = FIRST + Math.min(many, Math.max(1, Math.round(Number(which.value)) || 1)) - 1; void begin(); });
  const layoutRow = el('div', { className: 'layout' }, el('label', { className: 'label', htmlFor: 'layout' }, `Layout, 1 to ${many}`), el('div', { className: 'row' }, which, button('Again', () => void begin()), button('Next', () => next())));
  // Hands on the table.
  const tumbler = button('Put a tumbler in the way', () => toggleTumbler()), copied = button('Copy a link to this', () => void copy());
  // A page saved as one file has no address of its own to link to.
  copied.hidden = document.documentElement.dataset['mode'] !== undefined;
  const yours = button('Try it yourself', () => { mine = !mine; lead = null; void begin(); });
  yours.addEventListener('keydown', (e) => { const way = arrows[e.key as keyof typeof arrows]; if (!way || !mine || !player) return; e.preventDefault(); const w = player.run.world, far = 4 * LOOK.nudge; lead = inside([w[HEAD.finger]! + way[0] * far, w[HEAD.finger + 1]! + way[1] * far]); });
  /** A place on the table, or the nearest one to it that is. */
  const inside = ([x, y]: [number, number]): [number, number] => { const side = player!.run.world[HEAD.side]!, on = (v: number) => Math.min(side, Math.max(0, v)); return [on(x), on(y)]; };
  tumbler.hidden = yours.hidden = !!floor;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;
  // For the keyboard: which thing, and then the arrows move it.
  const chosen = el('select', { id: 'thing' }), handle = button('Move it', () => { if (held) drop(); else if (player && canTouch() && here(player.run.world, picked())) { held = lift(player.shown, picked()); say(`You are holding the ${called(picked())}. Move it with the arrow keys, and press Enter to put it down.`); wake(); } }), picked = () => Number(chosen.value);
  handle.addEventListener('keydown', (e) => { const way = arrows[e.key as keyof typeof arrows]; if (!way) return; e.preventDefault(); if (!held || held.go) handle.click(); if (held) { held.x += way[0] * LOOK.nudge; held.y += way[1] * LOOK.nudge; draw(); } });
  handle.addEventListener('blur', () => { if (held) drop(); });
  /** What a thing is called: its kind, and a number when there are more of them. */
  function called(i: number): string {
    const w = player!.run.world, kind = kindOf(w, i), same = Array.from({ length: w[HEAD.things]! }, (_, k) => k).filter((k) => kindOf(w, k) === kind);
    return same.length < 2 ? KIND_NAMES[kind] : i === spareOf(w) ? `extra ${KIND_NAMES[kind]}` : `${KIND_NAMES[kind]} ${same.indexOf(i) + 1}`;
  }
  /** The things that are there now, by name. */
  function listThings(w: Table): void {
    const all = Array.from({ length: w[HEAD.things]! }, (_, i) => i).filter((i) => here(w, i)), was = chosen.value, now = all.join(); if (chosen.dataset['all'] === `${problem} ${now}`) return;
    chosen.dataset['all'] = `${problem} ${now}`; chosen.replaceChildren(...all.map((i) => el('option', { value: String(i) }, called(i)[0]!.toUpperCase() + called(i).slice(1)))); if (all.includes(Number(was)) && was) chosen.value = was;
  }
  const others = METHODS.map((m) => ({ m, b: button(NAMES[m], () => void sameMoment(m)) })), same = el('div', { className: 'same' }, el('p', { className: 'label' }, 'Same moment, other policy'), el('div', { className: 'row' }, ...others.map(({ b }) => b)));

  const cells = ['Move', 'In place', 'Plans weighed', 'Time to think'].map((name) => { const b = el('b', {}, '\u2013'); return { b, cell: el('div', {}, el('span', {}, name), b) }; }), glass = el('div', { className: 'glass', ariaHidden: 'true' }, ...cells.map(({ cell }) => cell));
  const key = el('ul', { className: 'key' }, el('li', { className: 'takes' }, 'Where it goes next'), el('li', { className: 'later' }, 'The rest of that plan'), el('li', {}, 'Other plans it weighs'));
  const main = el('main', { className: 'room' }, el('header', {}, el('p', { className: 'kicker' }, 'A robot policy, on your own device'), el('h1', {}, 'Robot school'), el('p', { className: 'lead' }, 'One fingertip has to set the table, from one tray to a table for eight. Before it moves, it draws many plans out of noise and follows one. Move anything, and it plans again. Or try a puzzle yourself.')),
    el('div', { className: 'wide' }, el('section', { className: 'stage', ariaLabel: 'The table' }, el('div', { className: 'hud' }, el('div', { className: 'top' }, canvas), el('i', { className: 'fold', ariaHidden: 'true' })), says, key, described),
      el('section', { className: 'controls', ariaLabel: 'Controls' }, glass, el('div', { className: 'row' }, tumbler, yours, copied), problems.box, ...(floor ? [] : [riddles.box]), methods.box, el('div', { className: 'pair' }, dials.flow.box, dials.diffusion.box, commits.box), paces.box, stepper, same, layoutRow, el('details', { className: 'keys' }, el('summary', {}, 'Move things with the keyboard'), el('div', { className: 'row fields' }, el('label', { htmlFor: 'thing' }, 'Which one ', chosen), handle)))));
  tumbler.classList.add('fill'); root.append(main);
  if (floor) { same.hidden = true; root.querySelector<HTMLElement>('.keys')!.hidden = true; says.before(el('p', { className: 'recorded' }, `Recorded on ${new Date(`${floor.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' })}. The room is resting, so these are real episodes that were played before.`)); }

  const view = tableView(canvas);
  /** What the site asks for, when the room stands in its window. */
  const obey = (message: ToProject): void => {
    if (message.type === 'hello') { dressed.wear(message.theme); move(message.reducedMotion || less.matches); return; }
    if (message.type === 'pause' || message.type === 'resume') { resting = message.type === 'pause'; if (!resting) wake(); return; }
    const asks = readControl(message); if (!asks) return;
    if ('lesson' in asks) { problem = asks.lesson; void begin(); } else if ('method' in asks) void change(asks.method, dial(asks.method).includes(steps) ? steps : 4);
    else if ((method === 'flow' || method === 'diffusion') && dial(method).includes(asks.steps)) void change(method, asks.steps);
  };
  /** Puts every control where the room is. */
  function refresh(): void {
    if (!mine) signals.method(method);
    methods.show(mine ? null : method); yours.setAttribute('aria-pressed', String(mine)); yours.textContent = mine ? 'Let a method play' : 'Try it yourself'; key.hidden = mine; canvas.classList.toggle('mine', mine); problems.show(problem); riddles.show(problem); paces.show(pace); which.value = layout >= FIRST && layout < END ? String(layout - FIRST + 1) : '';
    const learned = method === 'diffusion' ? 'diffusion' : 'flow', stepping = !floor && !mine && (method === 'flow' || method === 'diffusion');
    dials.flow.box.hidden = learned !== 'flow'; dials.diffusion.box.hidden = learned !== 'diffusion'; dials[learned].show(String(dial(learned).includes(steps) ? steps : 4), stepping);
    commits.show(String(carries), !floor && !mine);
    stepper.hidden = pace !== 'step' || mine; scrub.disabled = method !== 'flow' && method !== 'diffusion'; go.disabled = !player || player.phase !== 'thinking';
    if (pace === 'step') tellScrub();
    const w = player?.run.world, free = !!player && canTouch();
    tumbler.textContent = w && here(w, spareOf(w)) ? 'Take the tumbler away' : 'Put a tumbler in the way'; tumbler.disabled = !free;
    if (w) listThings(w); chosen.disabled = handle.disabled = !free;
    for (const { m, b } of others) b.disabled = !player || mine || m === method;
  }
  function tellScrub(): void { const all = method === 'flow' || method === 'diffusion' ? steps : 0, at = Number(scrub.value) * all; scrubSays.textContent = !all ? 'This method writes its plan in one go.' : at === 0 ? 'Pure noise' : at >= all ? `Finished, after ${all} ${all === 1 ? 'step' : 'steps'}` : `Step ${Math.ceil(at)} of ${all}`; }
  const far = (d: number) => (d < 0.02 ? 'in place' : `${Math.round(100 * d)} hundredths of the table away`);
  function describe(w: Table): void {
    const parts = [`Move ${player!.run.move} of ${limitOf(w).toLocaleString('en-GB')}.`], fallen = tipped(w);
    if (isSmall(w)) { for (const [j, kind] of (['thali', 'spoon'] as const).slice(0, w[HEAD.outlines]).entries()) parts.push(`The ${kind} is ${far(farFrom(w, j, j))}.`); if (here(w, spareOf(w))) parts.push(fallen ? 'The tumbler has tipped over.' : 'A tumbler stands on the table.'); }
    else { parts.push(`${inPlace(w)} of ${w[HEAD.outlines]} things are in place.`); if (fallen) parts.push(fallen === 1 ? 'One tumbler has tipped over.' : `${fallen} tumblers have tipped over.`); if (here(w, spareOf(w))) parts.push('An extra tumbler stands in the way.'); }
    described.textContent = parts.join(' ');
  }

  // Behind the room.
  let waiting: ((o: Outcome | null) => void) | null = null;
  /** The Board waits for one episode at a time. */
  const settled = (o: Outcome | null) => { const tell = waiting; waiting = null; tell?.(o); };
  const panels = openPanels({
    live: setting.runs === 'live', plays: !floor,
    play: (e) => new Promise((resolve) => { settled(null); look(); void begin(e).then(() => { waiting = resolve; }); }),
    open(link) { const read = readLink(link); if (read.ok) { look(); void begin(read.episode, 0, 'An episode from the gallery.'); } },
    actor: actorFor,
  });
  const dressed = dress(() => draw()); main.append(panels.box, dressed.box);
  function trace(): void {
    if (!player) return; const { run } = player, stepping = run.method === 'flow' || run.method === 'diffusion', actor = ready.get(nameOf(run.method, problem)), weighs = manyIn(player), d = filled(run.world), done = d.reduce((sum, one) => sum + one, 0);
    [String(run.move), `${done} of ${d.length}`, String(weighs), floor ? 'recorded' : mine ? 'yours' : thought.ms ? `${thought.ms.toFixed(thought.ms < 10 ? 1 : 0)} ms` : '\u2013'].forEach((text, i) => { const { b } = cells[i]!; if (b.textContent !== text) b.textContent = text; });
    panels.tell({ move: run.move, most: limitOf(run.world), why: thought.why, ms: thought.ms, steps: stepping ? run.steps : 0, carries: episode.carries, candidates: weighs, fast: !actor || actor.fast !== false, layout: named(), seed: episode.seed });
  }

  // An episode.
  const told = {
    now: () => performance.now(), hand: () => hand(),
    onPlan(_plan: Plan, why: Why, ms: number, looks: boolean) { thought = { ms: looks ? ms : thought.ms, why }; if (!floor && ms) signals.plan(thought.ms, performance.now()); if (pace === 'step' && looks) { scrub.value = '1'; refresh(); } if (player) { describe(player.run.world); trace(); } },
    onEnd(outcome: Outcome) {
      last = outcome; ended++; rested = 0; held = null; signals.outcome(outcome);
      const who = nameNow(), { done, of, moves } = outcome, fell = outcome.tipped === 1 ? 'a tumbler' : `${outcome.tipped} tumblers`;
      say(outcome.success ? `${who}: everything in place at move ${moves.toLocaleString('en-GB')}.` : isBig(problem) ? `${who}: ${done} of ${of} in place after ${moves.toLocaleString('en-GB')} moves${outcome.tipped ? `, with ${fell} tipped` : ''}.` : outcome.tipped ? `${who}: it tipped the tumbler at move ${moves}.` : `${who}: out of time after ${moves} moves.`);
      describe(player!.run.world); refresh(); trace(); settled(episode.changes.length || episode.switches.length ? null : outcome);
    },
  };
  async function fetchFor(m: Method, on = problem): Promise<boolean> {
    const name = nameOf(m, on); if (floor || mine || ready.has(name)) return true;
    say(`Fetching the network for ${NAMES[m].toLowerCase()}.`);
    try { ready.set(name, await driverFor(m, isBig(on))); return true; } catch (e) { say(`${(e as Error).message} Choose it again to try once more.`); return false; }
  }
  const candidates = () => ([...ready.values()].every((a) => a.fast !== false) ? weighed : Math.min(weighed, 10));
  const named = () => (layout >= FIRST && layout < END ? `Layout ${layout - FIRST + 1}` : `Layout ${layout.toLocaleString('en-GB')} of the teaching set`);
  /** Starts an episode: the one that is given, with everything that was done in it, or a fresh one from the controls. `at` begins at that move. */
  async function begin(given?: Episode, at = 0, saying = ''): Promise<void> {
    const turn = ++asked, once = given && { ...given, changes: [...given.changes], switches: [...given.switches] };
    held = null; if (given) mine = false; settled(null); refresh();
    for (const m of new Set(once ? [once.method, ...once.switches.map((s) => s.method)] : [method])) if (!await fetchFor(m, once?.problem ?? problem) || turn !== asked) return;
    const kept = floor?.episodes.find(({ episode: e }) => e.problem === problem && e.layout === layout && e.method === method);
    episode = kept ? { ...kept.episode } : once ?? episodeOf({ problem, layout, method, steps, carries: mine ? 1 : carries }); player = null;
    ({ problem, layout } = episode); ({ method, steps } = episode); if (!mine) ({ carries } = episode);
    // A big table takes many times longer to set, so it plays fast until a visitor has picked a pace.
    if (!paced) pace = mine ? 'live' : isBig(problem) ? 'fast' : setting.thinking;
    const made = new Player(episode, (m) => (mine ? visitor : kept?.driver) ?? ready.get(nameOf(m, episode.problem))!, pace, calm ? 0 : LOOK.hold, candidates(), told, at);
    player = made; ({ method, steps } = made.run); rested = 0; const ask = isRiddle(problem) ? ASKS[problem] : `${named()}. ${mine ? 'Push everything into its outline.' : `${NAMES[method]}.`}`; say(saying || (mine ? `${ask} The fingertip follows your pointer, or your finger on the table.` : ask)); describe(made.run.world); refresh(); trace(); wake();
  }
  /** The next of the test's layouts, with the method that is chosen now. */
  function next(): void { layout = layout >= FIRST && layout < FIRST + many - 1 ? layout + 1 : FIRST; void begin(); }

  // What a hand does.
  const FULL = `This episode holds ${MOST_CHANGES} changes, which is all that a link can carry. Start another to go on.`;
  const canTouch = () => !floor && !!player && player.phase !== 'over' && !player.run.over;
  /** Writes something down as done at this move, and has the policy think again. */
  function did(change: Parameters<typeof write>[1], saying: string): void {
    const now = player!.run.move;
    if (write(episode, change, now)) { player!.again(true); say(saying); } else say(change ? FULL : 'There is no room for that there.');
    refresh(); wake();
  }
  const put = (what: Held) => `You moved the ${called(what.thing)}.${mine ? '' : ` ${nameNow()} plans again.`}`;
  /** The hand lets go. The thing is put down now when the table rests on a plan, or at the end of the move that is under way. */
  function drop(): void { if (!held) return; if (player?.phase === 'moving') { held.go = true; return; } const what = held; held = null; if (player && canTouch()) did(putDown(player.run.world, player.run.move, what), put(what)); }
  /** Before every move, whatever a hand holds is put where the hand is by now, so the table goes on and the policy sees it move. */
  function hand(): void {
    if (!held || !player) return;
    const what = held, { world, move } = player.run, change = putDown(world, move, what);
    if (change && !write(episode, change, move)) { held = null; say(FULL); } else if (what.go) { held = null; say(put(what)); }
    if (!held) refresh();
  }
  function toggleTumbler(): void {
    if (!player || !canTouch()) return;
    player.finish(); const { world, move } = player.run;
    if (here(world, spareOf(world))) did(takeAway(move, spareOf(world)), `You took the tumbler away at move ${move}.`);
    else did(putDown(world, move, inTheWay(world)), `You put a tumbler down at move ${move}.${mine ? '' : ` ${nameNow()} plans again.`}`);
  }
  /** Winds back to the last thing that was done by hand, or to the start, and plays on from there with another method. */
  async function sameMoment(m: Method): Promise<void> {
    if (!player || !await fetchFor(m)) return;
    const at = episode.changes.at(-1)?.move ?? 0, k = dial(m).includes(steps) ? steps : 4;
    await begin({ ...episode, switches: [...episode.switches.filter((s) => s.move < at), { move: at, method: m, steps: k }] }, at, `Back to move ${at}. ${NAMES[m]} takes over from there.`);
  }
  async function copy(): Promise<void> {
    const link = writeLink(episode); history.replaceState(null, '', link);
    try { await navigator.clipboard.writeText(location.href); say('Copied. The link plays this episode again, with everything you did in it.'); } catch { say('The address of this page is now a link to this episode.'); }
  }
  /** Opens what the address asks for, or the page's own first episode when it asks for nothing or for something broken. */
  function open(): void {
    if (!location.hash || floor) { void begin(); return; }
    const read = readLink(location.hash);
    if (read.ok) void begin(read.episode, 0, 'An episode from a link.'); else void begin(undefined, 0, `${read.says} Here is another episode.`);
  }
  addEventListener('hashchange', open);
  /** A hand reaches as far on the glass whatever the table's size, so it reaches further on a big table. */
  const reach = (with_: string) => (with_ === 'mouse' ? LOOK.reach.mouse : LOOK.reach.finger) * (player ? player.run.world[HEAD.side]! : 1);
  canvas.addEventListener('pointerdown', (e) => {
    if (mine && player && e.button === 0) { lead = inside(view.at(e)); canvas.setPointerCapture(e.pointerId); return; }
    if (e.button !== 0 || !player || !canTouch() || (held && !held.go)) return;
    const [x, y] = view.at(e), found = under(player.shown, x, y, reach(e.pointerType)); if (!found) return;
    e.preventDefault(); held = found;
    canvas.setPointerCapture(e.pointerId); wake();
  });
  canvas.addEventListener('pointermove', (e) => { const [x, y] = view.at(e); if (mine) { if (player) lead = inside([x, y]); return; } if (held && !held.go && canvas.hasPointerCapture(e.pointerId)) { held.x = x; held.y = y; draw(); } else if (!held && e.pointerType === 'mouse') canvas.classList.toggle('grab', !!player && canTouch() && !!under(player.shown, x, y, reach('mouse'))); });
  canvas.addEventListener('pointerup', (e) => { if (held && canvas.hasPointerCapture(e.pointerId)) drop(); });
  canvas.addEventListener('pointercancel', () => { drop(); wake(); });
  // A finger on a thing moves it. A finger anywhere else scrolls the page.
  canvas.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t && player && canTouch() && (mine || under(player.shown, ...view.at(t), reach('touch')))) e.preventDefault(); }, { passive: false });
  /** Another method, or another number of steps, from the next move on. */
  async function change(m: Method, k: number): Promise<void> {
    const turn = ++asked;
    if (floor || mine) { mine = false; method = m; steps = floor ? OPENS.steps : k; void begin(); return; }
    if (!await fetchFor(m) || turn !== asked) { refresh(); return; }
    method = m; steps = k;
    if (player && player.phase !== 'over') { const now = player.run.move; write(episode, null, now); if (full(episode)) { say(FULL); ({ method, steps } = player.run); refresh(); return; } episode.switches.push({ move: now, method, steps }); if (player.phase === 'thinking') player.again(false); say(`${NAMES[method]} takes over at move ${player.run.move}.`); refresh(); wake(); } else void begin();
  }

  /** Whether another table follows by itself. */
  const goesOn = () => pace !== 'step' && !mine;
  // Time. Nothing runs while the page is hidden, or while nothing on it changes.
  let running = 0, before = 0;
  function frame(now: number): void {
    running = 0; const ms = before ? now - before : 0; before = now;
    if (!player || document.hidden || resting) return;
    if (player.phase === 'over') { rested += ms; if (goesOn() && rested > (last?.success ? LOOK.after : LOOK.afterMiss)) { next(); return; } } else player.tick(ms);
    draw();
    if (!player.waits || (player.phase === 'over' && goesOn())) running = requestAnimationFrame(frame);
  }
  function wake(): void { if (!running) { before = 0; running = requestAnimationFrame(frame); } }
  function draw(): void {
    if (!player) return;
    const { run, origin, phase } = player, w = held ? withHeld(player.shown, held) : player.shown, plan = run.plan;
    view.draw(w, plan && phase !== 'over' ? (pen, line) => drawFan(pen, { plan, origin, look: player!.look!, steps: run.steps, carries: episode.carries, formed: pace === 'step' && phase === 'thinking' && player!.waits ? Number(scrub.value) : player!.formed, since: player!.since }, line / LOOK.line) : undefined);
    drawn++;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  new ResizeObserver(() => draw()).observe(canvas);
  const move = (still: boolean) => { calm = still; if (player) player.hold = calm ? 0 : LOOK.hold; };
  less.addEventListener('change', () => move(less.matches));
  Object.defineProperty(globalThis, 'robotSchool', { configurable: true, get: (): Probe | null => player && { world: player.run.world.slice(), phase: player.phase, move: player.run.move, method: player.run.method, steps: player.run.steps, carries: episode.carries, problem, layout: episode.layout, candidates: manyIn(player), drawn, ended, last, ms: thought.ms, why: thought.why, changes: deeds(episode.changes).length, link: writeLink(episode) } });
  open(); listen(obey);
}
