/** The Board: what 500 layouts that nothing was taught on have to say. Every number comes from the recorded file, and any layout can be played again here and held against its record. */
import type { Actor, Outcome } from '../../core/episode.ts';
import { episodeOf, OPENING } from '../../core/episode.ts';
import { bytesFrom } from '../../core/bytes.ts';
import type { Episode } from '../../core/link.ts';
import { start } from '../../core/layout.ts';
import { LESSONS, METHODS, SPEC, type Lesson, type Method } from '../../core/spec.ts';
import { button, el } from '../dom.ts';
import { LESSON_NAMES, NAMES } from '../names.ts';
import { percent, range, strips, type StripRow } from './strip.ts';
import type { BoardFile, Kept } from './types.ts';

export interface Host {
  /** Whether runs may be made here, and whether a kept episode can be played at all. */
  live: boolean; plays: boolean;
  /** Plays an episode on the room's table, and answers when it ends. Null when somebody did something else instead. */
  play(episode: Episode): Promise<Outcome | null>;
  /** Shows an episode that a link holds. */
  open(link: string): void;
  actor(method: Method): Promise<Actor>;
}
export const TEST = SPEC.sets.test[0];
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1), points = (v: number) => `${Math.abs(Math.round(100 * v))} ${Math.abs(Math.round(100 * v)) === 1 ? 'point' : 'points'}`;
const section = (question: string, says: string, ...inside: (Node | string)[]) => el('section', {}, el('h3', {}, question), el('p', {}, says), ...inside);
const soft = (text: string) => el('p', { className: 'soft' }, text);

/** How one layout ended, from the file or from here. */
export interface Ended { success: boolean; tipped: boolean; moves: number; print: string }
export function recordedEnd(board: BoardFile, method: Method, lesson: Lesson, layout: number): Ended | null {
  const kept = board.replay[method]?.[lesson], i = layout - TEST; if (!kept || i < 0 || i >= board.layouts) return null;
  const how = bytesFrom(kept.ends)![i]!, moves = bytesFrom(kept.moves)!, prints = bytesFrom(kept.prints)!;
  return { success: how === 1, tipped: how === 2, moves: (moves[2 * i]! << 8) | moves[2 * i + 1]!, print: Array.from(prints.subarray(4 * i, 4 * i + 4), (b) => b.toString(16).padStart(2, '0')).join('') };
}
export const endOf = (o: Outcome): Ended => ({ success: o.success, tipped: o.tipped, moves: o.moves, print: o.fingerprint });
export const inWords = (e: Ended): string => (e.success ? `success at move ${e.moves}` : e.tipped ? `the tumbler tipped at move ${e.moves}` : `out of time at move ${e.moves}`);

/** Says who is ahead of whom, and only as firmly as the interval lets it. */
export function ahead(board: BoardFile, than: Method, lesson: Lesson = 'D'): string {
  const { by } = board.ahead.find((a) => a.than === than && a.lesson === lesson)!, other = than === 'planner' ? 'the planner' : lower(NAMES[than]);
  return by.low > 0 ? `${points(by.mean)} ahead of ${other}` : by.high < 0 ? `${points(by.mean)} behind ${other}` : `level with ${other}, as far as these runs can tell`;
}
/** Which side of the planner's bar a network is on, in words. */
export function clears(board: BoardFile, lesson: Lesson = 'D'): string {
  const bar = board.bar[lesson], flow = board.success[lesson].find((r) => r.method === 'flow')!;
  const rule = 'Our robot Bhidu adopts a learned skill only if it beats the classical one by 10 points.';
  if (bar > 1) return `${rule} The planner finishes ${percent(bar - 0.1)}, so no network can clear that bar here, and flow matching does not.`;
  return `${rule} The dashed line is the planner's ${percent(bar - 0.1)} and ten points more, which is ${percent(bar)}. Flow matching, at ${percent(flow.mean)}, ${flow.low > bar ? 'clears it' : 'does not clear it'}.`;
}

export function openBoard(into: HTMLElement, board: BoardFile, host: Host): void {
  const full = board.success.D, of = (m: Method, rows = full) => rows.find((r) => r.method === m)!, day = new Date(`${board.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' });
  const byMethod = (rows: typeof full): StripRow[] => rows.map((r) => ({ name: NAMES[r.method], bar: r, more: [percent(r.tipped), percent(r.placement.mean)], strong: r.method === 'flow' }));

  // Run it here.
  const which = el('input', { type: 'number', min: '1', max: String(board.layouts), value: '1', inputMode: 'numeric', id: 'board-layout' }), method = el('select', { id: 'board-method' }, ...METHODS.map((m) => el('option', { value: m }, NAMES[m]))), lesson = el('select', { id: 'board-lesson' }, ...LESSONS.map((l) => el('option', { value: l, selected: l === 'D' }, LESSON_NAMES[l]))), said = el('p', { className: 'ran' });
  said.setAttribute('role', 'status');
  const run = button('Run it here', () => {
    const m = method.value as Method, l = lesson.value as Lesson, layout = TEST + Math.min(board.layouts, Math.max(1, Math.round(Number(which.value)) || 1)) - 1, was = recordedEnd(board, m, l, layout); which.value = String(layout - TEST + 1);
    if (!was) return;
    said.textContent = `Recorded: ${inWords(was)}. Playing it on the table now.`;
    void host.play(episodeOf({ lesson: l, layout, method: m })).then((o) => {
      if (!o) { said.textContent = `Recorded: ${inWords(was)}. It did not play to its end here.`; return; }
      const here = endOf(o), same = here.print === was.print && here.moves === was.moves;
      said.textContent = `Recorded: ${inWords(was)}. Here: ${inWords(here)}. ${same ? 'They agree to the last bit.' : 'They should agree to the last bit, so this is a bug, and worth telling us about.'}`; said.classList.toggle('warn', !same);
    });
  });

  // Time is this device's own.
  const cells = new Map(board.steps.map((s) => [s, el('span', {}, '–')])), timed = button('Time it on this device', () => { timed.disabled = true; void time().finally(() => { timed.disabled = false; }); });
  async function time(): Promise<void> {
    const w = start('D', TEST);
    for (const [s, cell] of cells) {
      const actor = await host.actor(s.method), goes: number[] = []; cell.textContent = '…';
      for (let g = 0; g < 7; g++) { await new Promise((go) => setTimeout(go)); const many = s.steps > 16 ? 1 : 8, began = performance.now(); for (let i = 0; i < many; i++) actor.plan(w, w, { seed: i, move: 0, steps: s.steps, candidates: 1 }); goes.push((performance.now() - began) / many); }
      cell.textContent = `${goes.sort((a, b) => a - b)[3]!.toFixed(1)} ms`;
    }
  }

  const bestOf = <T extends { bar: { mean: number } }>(all: readonly T[]) => all.reduce((a, b) => (b.bar.mean > a.bar.mean ? b : a)), at = (m: 'flow' | 'diffusion', k: number) => board.steps.find((s) => s.method === m && s.steps === k)!.bar;
  const flowBest = bestOf(board.steps.filter((s) => s.method === 'flow')), diffusionBest = bestOf(board.steps.filter((s) => s.method === 'diffusion')), least = board.teaching[0]!, most = board.teaching.at(-1)!, at1 = board.commits.find((c) => c.carries === OPENING.carries)!, paper = board.commits.find((c) => c.carries === SPEC.policy.carries)!, bestCommit = board.commits.reduce((a, b) => (b.flow.mean > a.flow.mean ? b : a));
  const gallery = (kept: readonly Kept[]) => el('ul', { className: 'kept' }, ...kept.map((k) => el('li', {}, host.plays ? button(`Layout ${k.layout.toLocaleString('en-GB')}`, () => host.open(k.link)) : `Layout ${k.layout.toLocaleString('en-GB')}.`, ` ${k.says}`)));
  const { forks } = board, tips = (carries: number) => forks.tipped.find((t) => t.carries === carries)!, now = tips(OPENING.carries), long = tips(forks.carries), moves = (k: number) => `${k} ${k === 1 ? 'move' : 'moves'}`;

  into.className = 'rows';
  into.replaceChildren(
    el('p', {}, `Each network was trained ${board.seeds} times, and the runs differ only in the seed that their luck comes from. Every one of them then played the same ${board.layouts} layouts, which nothing was taught on. Recorded on ${day}.`),
    soft(`A dot is one trained network. The upright mark is their mean, and the bar is its 95% interval, over the luck of the training and of the layouts. The network that plays in this room is always the first one, settled before it was trained.`),
    section('How often does it set the whole tray?', `Flow matching sets ${percent(of('flow').mean)} of the full trays. It is ${ahead(board, 'regression')}, ${ahead(board, 'diffusion')}, and ${ahead(board, 'planner')}.`,
      strips({ caption: 'Full trays set, of 500', of: 'network', rows: byMethod(full), heads: ['Tipped', 'Placed'], line: { at: board.bar.D, says: clears(board) } }),
      el('div', { className: 'scroll' }, el('table', { className: 'plain' }, el('caption', {}, 'The easier lessons'), el('thead', {}, el('tr', {}, el('td'), ...METHODS.map((m) => el('th', { scope: 'col' }, NAMES[m])))), el('tbody', {}, ...(['A', 'B', 'C'] as const).map((l) => el('tr', {}, el('th', { scope: 'row' }, LESSON_NAMES[l]), ...METHODS.map((m) => { const r = of(m, board.success[l]); return el('td', { title: range(r) }, percent(r.mean)); })))))),
      soft('Placed is the share of the way that the objects were brought, and it counts trays that were not finished.')),
    ...(host.live ? [section('Can you check that?', 'Pick any of the 500 layouts. It plays on the table, on your device, and has to end exactly as its record says.', el('div', { className: 'row fields' }, el('label', {}, 'Layout ', which), el('label', {}, 'Method ', method), el('label', {}, 'On the table ', lesson), run), said)] : []),
    section('What if it is knocked?', `At move ${SPEC.shove.move} the thing being pushed is knocked aside. Knocked ${Math.round(100 * board.shoved.at(-1)!.far)} hundredths of the table, flow matching still sets ${percent(of('flow', board.shoved.at(-1)!.rows).mean)}, against ${percent(of('flow').mean)} untouched.`,
      ...board.shoved.map(({ far, rows }) => strips({ caption: `Knocked ${Math.round(100 * far)} hundredths of the table`, of: 'network', rows: byMethod(rows), heads: ['Tipped', 'Placed'] }))),
    section('What if a tumbler comes down in its way?', `On a table without one, a tumbler is put in the way at move ${board.dropped.move}, as the room's own button does it. Flow matching still sets ${percent(of('flow', board.dropped.rows).mean)}, and the planner ${percent(of('planner', board.dropped.rows).mean)}. Untouched, they set ${percent(of('flow', board.success.C).mean)} and ${percent(of('planner', board.success.C).mean)}.`,
      strips({ caption: 'Thali and spoon set, with a tumbler put in the way', of: 'network', rows: byMethod(board.dropped.rows), heads: ['Tipped', 'Placed'] })),
    section('How many steps does it need?', `Flow matching is at its best with ${flowBest.steps} ${flowBest.steps === 1 ? 'step' : 'steps'}, at ${percent(flowBest.bar.mean)}, and one step gives ${percent(at('flow', 1).mean)}. Diffusion is at its best with ${diffusionBest.steps}, at ${percent(diffusionBest.bar.mean)}, and ${percent(at('diffusion', 4).mean)} with 4.`,
      strips({ caption: 'Full trays set, by refinement steps', of: 'network', rows: board.steps.map((s) => ({ name: `${NAMES[s.method]}, ${s.steps}`, bar: s.bar, more: host.live ? [cells.get(s)!] : [], strong: s.method === 'flow' && s.steps === OPENING.steps })), heads: host.live ? ['One plan'] : [] }), ...(host.live ? [el('div', { className: 'row' }, timed), soft('The time is for the one plan that the policy needs. The room draws thirty.')] : [])),
    section('How long should it commit?', `It writes 16 moves and then carries out only some of them before it plans again. Flow matching does best with ${moves(bestCommit.carries)}, at ${percent(bestCommit.flow.mean)}. Diffusion Policy carries out ${SPEC.policy.carries}, and then flow matching sets ${percent(paper.flow.mean)} and plain regression ${percent(paper.regression.mean)}. Planning again before every move, they set ${percent(at1.flow.mean)} and ${percent(at1.regression.mean)}.${paper.flow.low > paper.regression.high && at1.flow.low <= at1.regression.high ? ' So averaging costs the most when it commits, and thinking again soon hides it.' : ''}`,
      strips({ caption: 'Full trays set, by the moves it carries out', of: 'network', rows: board.commits.flatMap((c) => (['flow', 'regression'] as const).map((m) => ({ name: `${moves(c.carries)}, ${lower(NAMES[m])}`, bar: c[m], strong: m === 'flow' && c.carries === OPENING.carries }))) })),
    ...(board.naming.length ? [naming(board.naming)] : []),
    section('How much teaching does it take?', `${least.demos} demonstrations give ${percent(least.bar.mean)}, and ${most.demos.toLocaleString('en-GB')} give ${percent(most.bar.mean)}. The room's own networks were also corrected while they practised, and reach ${percent(of('flow').mean)}.`,
      strips({ caption: 'Full trays set by flow matching, taught by watching the planner', of: 'network', rows: board.teaching.map((t) => ({ name: t.demos.toLocaleString('en-GB'), bar: t.bar })) }), soft('Three networks for each count, all trained for the same number of steps.')),
    section('What does shrinking it cost?', `The networks travel with every weight cut to 8 bits. On ${board.shrink[0]!.layouts} other layouts, ${board.shrink.map((s) => `${lower(NAMES[s.method])} finishes ${percent(s.small, 1)} shrunk and ${percent(s.full, 1)} whole`).join(', ')}.`),
    ...(board.pusht ? [pusht(board.pusht)] : []),
    section('What if there are two right ways round?', `Here a tumbler stands exactly in the way, in ${forks.layouts} layouts. In ${forks.split} of them flow matching's thirty plans go both ways round. Plain regression only ever has one plan, the average of them. Planning again before every move, regression tips the tumbler in ${now.regression} and flow matching in ${now.flow}. Committing to ${forks.carries} moves, they tip it in ${long.regression} and ${long.flow}.`,
      ...(forks.flowPasses.length ? [el('h4', {}, `Committing to ${forks.carries} moves, regression tips it and flow matching does not`), gallery(forks.flowPasses)] : []), ...(forks.regressionPasses.length ? [el('h4', {}, 'The other way round'), gallery(forks.regressionPasses)] : [])),
    section('What can it not do?', 'These full trays are missed the most often. Pick one to watch it go wrong.', ...board.misses.map(({ method: m, kept }) => el('details', {}, el('summary', {}, `${NAMES[m]}: ${kept.length} trays`), gallery(kept)))),
  );
}

/** What each rule asks its network for. Flow matching's paper asks for the direction, and diffusion's for the noise. */
function naming(rows: BoardFile['naming']): HTMLElement {
  const of = (m: string, names: string) => rows.filter((r) => r.method === m && r.names === names).map((r) => r.bar.mean).reduce((a, b) => Math.max(a, b), 0);
  return section('What should the network be asked for?', `Both rules start from noise and end on a plan. The papers ask the network for the direction to go, or for the noise to take away. Here both ask it for the finished plan. Flow matching gets ${percent(of('flow', 'the plan'))} that way and ${percent(of('flow', 'the direction'))} with the direction. Diffusion gets ${percent(of('diffusion', 'the plan'))}, and at best ${percent(of('diffusion', 'the noise'))} with the noise.`,
    strips({ caption: 'Full trays set, by what the network names', of: 'network', rows: rows.map((r) => ({ name: `${NAMES[r.method]}, ${r.names}, ${r.steps} steps`, bar: r.bar, strong: r.names === 'the plan' })) }), soft('Three networks each, with the same rows and the same length of training.'));
}

/** The task that this kind of policy is usually measured on, with the published figures beside it and what each one had to work with. */
function pusht({ rows, episodes, training }: NonNullable<BoardFile['pusht']>): HTMLElement {
  const best = (['flow', 'diffusion', 'regression'] as const).map((m) => rows.filter((r) => r.method === m).reduce((a, b) => (b.success.mean > a.success.mean ? b : a)));
  return section('How does it do on a task that others use?', `Push-T is the usual test for this kind of policy. The same small network learned from its 206 public demonstrations. ${best.map((r, i) => `${i ? lower(NAMES[r.method]) : NAMES[r.method]} succeeds in ${percent(r.success.mean)}`).join(', ')}.`,
    strips({ caption: `Push-T solved, of ${episodes} starts in its official simulator`, of: 'network', rows: rows.map((r) => ({ name: r.method === 'regression' ? NAMES[r.method] : `${NAMES[r.method]}, ${r.steps}`, bar: r.success, more: [r.coverage.mean.toFixed(2)] })), heads: ['Coverage'] }),
    el('ul', {}, el('li', {}, `Ours reads the corners of the T as positions, has about half a million weights, and trained for ${training.toLocaleString('en-GB')} steps on a processor.`),
      el('li', {}, 'LeRobot\'s published diffusion policy reads pictures, has about 300 million weights and trained for 175,000 steps. Its authors report 65.4% success and a coverage of 0.955 over 500 episodes.'),
      el('li', {}, 'For reading positions, the Diffusion Policy paper reports a coverage of 0.95 at the best checkpoint and 0.91 on average for its convolutional network.')),
    soft('Its simulator is written in Python, so this row cannot be played here.'));
}
