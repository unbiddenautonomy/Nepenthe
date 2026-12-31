/**
 * What stands behind the room: the Board, the Card, the Trace and the Ledger. Every project on the site is to have the
 * same four one day, from one shared package. Until then these are plain ones, and `openPanels` is all that the room
 * knows of them. Nothing is fetched until one that needs it is opened.
 */
import { LOOKS } from '../../core/episode.ts';
import { SPEC } from '../../core/spec.ts';
import { button, el } from '../dom.ts';
import { openBoard, type Host } from './board.ts';
import type { BoardFile, CardFile, LedgerFile, TraceNow } from './types.ts';

export interface File { board: BoardFile; card: CardFile; ledger: LedgerFile }
let asked: Promise<File> | null = null;
export function boardFile(): Promise<File> {
  const inside = document.getElementById('board-file')?.textContent;
  asked ??= inside ? Promise.resolve(JSON.parse(inside) as File) : fetch(`${import.meta.env.BASE_URL}board.json`).then((r) => { if (!r.ok) throw new Error(`The Board did not arrive (${r.status}).`); return r.json() as Promise<File>; });
  asked.catch(() => { asked = null; });
  return asked;
}
const count = (n: number) => n.toLocaleString('en-GB'), kb = (n: number) => `${Math.round(n / 1000)} KB`;
const facts = (...list: [string, string | Node][]) => el('dl', { className: 'facts' }, ...list.map(([name, what]) => el('div', {}, el('dt', {}, name), el('dd', {}, what))));

/** Earlier work: what it is called, whose it is, and what this room took from it. */
const PRIOR: readonly (readonly [string, string, string, string])[] = [
  ['Diffusion Policy', 'https://arxiv.org/abs/2303.04137', 'Chi and others, 2023', 'The frame of the whole room: see the last 2 moments, write the next 16 moves, carry out some, and plan again. The diffusion rival is its method.'],
  ['Flow matching for generative modeling', 'https://arxiv.org/abs/2210.02747', 'Lipman and others, 2022', 'The rule that the room\'s own policy learns by.'],
  ['Flow straight and fast', 'https://arxiv.org/abs/2209.03003', 'Liu and others, 2022', 'The straight line from noise to a plan, and why one step gives an average.'],
  ['Back to basics', 'https://arxiv.org/abs/2511.13720', 'Li and He, 2025', 'Having the network name the finished plan, and not the way to it.'],
  ['A reduction of imitation learning to no-regret online learning', 'https://arxiv.org/abs/1011.0686', 'Ross and others, 2011', 'DAgger. The learner has a go, and the teacher shows how to put it right.'],
  ['Implicit behavioral cloning', 'https://arxiv.org/abs/2109.00137', 'Florence and others, 2021', 'Push-T goes back to a task in this paper.'],
  ['Streaming flow policy', 'https://arxiv.org/abs/2505.21851', '2025', 'A warning. It measured flow matching behind diffusion on Push-T, so nothing here is taken for granted.'],
  ['Deep reinforcement learning at the edge of the statistical precipice', 'https://arxiv.org/abs/2108.13264', 'Agarwal and others, 2021', 'How to report a handful of runs.'],
];

function openCard(into: HTMLElement, { card }: File): void {
  const { hidden, blocks, weights, bytes, demos, steps, batch, big } = card;
  into.replaceChildren(facts(
    ['What it is', `Three networks of one shape: ${SPEC.policy.inputs} numbers in, ${blocks} blocks of ${hidden}, and ${SPEC.policy.outputs} numbers out, which are the next ${SPEC.policy.plans} moves. ${count(weights)} weights each, in a file of ${kb(Math.max(...Object.values(bytes)))}. A plain network, where the papers use larger kinds.`],
    ['What it sees', 'Positions, and not pictures: where the fingertip, the thali, the spoon, the tumbler and the two outlines are, now and one move ago. That is the easier problem.'],
    ['What taught it', `${count(demos.planner)} demonstrations by a planner written by hand${demos.human ? ` and ${count(demos.human)} by a person` : ''}. In some the planner did all the work. In the others a half-taught network had a go, and the planner put it right. Only demonstrations that succeeded were kept.`],
    ['How it was taught', `${count(steps)} steps of ${count(batch)} rows each, on a processor. All three networks saw the same rows and trained equally long.`],
    ...(big ? [['Big tables and puzzles', `Three more networks play these, with ${big.seen} numbers to go by and ${count(big.weights)} weights each, in ${kb(big.bytes)}. However many things there are, one looks at seven: the five nearest to the fingertip, and the two nearest that can go to their places now. It is told what is still to do, which place each thing is for, what has to wait for another, and the next corner on the way round the walls, much as a map in a car would. What it learned is the pushing. They learned on ${count(big.tables)} tables, never one for more than four. In most, a half-taught network had a go and the planner put it right.`] as [string, string]] : []),
    ['Not for', 'Any claim about a real robot. This is a flat table with simple friction, and the world waits while the policy thinks.'],
    ['Licence', 'The code and the weights are not under an open licence. Push-T\'s demonstrations and its simulator are under Apache 2.0.']),
  el('h3', {}, 'What it is built on'), el('ul', { className: 'prior' }, ...PRIOR.map(([what, href, who, gave]) => el('li', {}, el('a', { href, target: '_blank', rel: 'noopener' }, what), ` ${who}. ${gave}`))));
}
function openLedger(into: HTMLElement, { ledger }: File): void {
  const hours = (m: number) => (m < 90 ? `${count(m)} minutes` : `${(m / 60).toFixed(1)} hours`);
  into.replaceChildren(facts(
    ['Money', '$0. No account, no key and nothing rented'], ['GPU hours', String(ledger.gpu)],
    ['Training', `${hours(ledger.training)}, added up over every network on the Board. A few trained at a time, on four processor cores`],
    ['Recording the Board', `${hours(ledger.recording)} of one processor core`],
    ['A person\'s time', ledger.person ? `${hours(ledger.person)} of demonstrations recorded by hand` : 'None yet. Every demonstration so far is the planner\'s'],
    ['Here, now', 'The network runs in this tab. Nothing leaves your device']), el('p', { className: 'soft' }, 'Read from the records, and not typed by anybody.'));
}
/** Returns what puts the newest numbers in. */
function openTrace(into: HTMLElement): (now: TraceNow) => void {
  const names = ['Move', 'Why it last planned', 'Thinking took', 'Steps', 'Plans again', 'Plans it weighed', 'Arithmetic', 'Layout', 'Noise seed'], cells = names.map(() => el('span'));
  into.replaceChildren(facts(...names.map((n, i): [string, Node] => [n, cells[i]!])), el('p', { className: 'soft' }, 'The table waits while the policy thinks, as is usual in simulation. A real robot cannot wait. The pause you see at the slow pace is for your eyes, and the real thinking is the time above.'));
  return (t) => [`${t.move} of ${t.most.toLocaleString('en-GB')}`, t.why, t.ms ? `${t.ms.toFixed(1)} thousandths of a second` : 'too short to measure', t.steps ? String(t.steps) : 'none', t.carries === 1 ? 'before every move' : `after ${t.carries} moves`, t.candidates > 1 ? `${t.candidates}${t.carries < LOOKS ? ', at every fourth move' : ''}. The first is always the one it takes${t.carries < LOOKS ? ', and in between it draws no others' : ''}` : '1', t.fast ? 'WebAssembly, four numbers at a time' : 'Plain JavaScript, because this browser lacks the fast kind. The plans are the same', t.layout, String(t.seed)].forEach((text, i) => { if (cells[i]!.textContent !== text) cells[i]!.textContent = text; });
}

const TITLES = { board: 'Board', card: 'Card', trace: 'Trace', ledger: 'Ledger' } as const;
export type PanelName = keyof typeof TITLES;
export interface Panels { box: HTMLElement; tell(now: TraceNow): void; open(name: PanelName | null): void; readonly shown: PanelName | null }
/** A row of four buttons, and the one panel that is open under them. */
export function openPanels(host: Host): Panels {
  let shown: PanelName | null = null, trace: ((now: TraceNow) => void) | null = null, last: TraceNow | null = null;
  const place = el('div', { className: 'panel plate', id: 'panel' }); place.hidden = true;
  const tabs = (Object.keys(TITLES) as PanelName[]).map((name) => { const b = button(TITLES[name], () => open(shown === name ? null : name)); b.setAttribute('aria-controls', 'panel'); return { name, b }; });
  const mark = () => { for (const { name, b } of tabs) b.setAttribute('aria-expanded', String(name === shown)); };
  function open(name: PanelName | null): void {
    shown = name; trace = null; mark(); place.hidden = !name; place.replaceChildren(); if (!name) return;
    const inside = el('div', {}, el('p', {}, 'Fetching the records.')); place.append(el('h2', {}, `The ${TITLES[name]}`), inside); place.setAttribute('aria-label', `The ${TITLES[name]}`);
    if (name === 'trace') { trace = openTrace(inside); if (last) trace(last); return; }
    boardFile().then((file) => { if (shown !== name || !inside.isConnected) return; if (name === 'board') openBoard(inside, file.board, host); else if (name === 'card') openCard(inside, file); else openLedger(inside, file); },
      (e: unknown) => { inside.replaceChildren(el('p', {}, (e as Error).message), button('Try again', () => open(name))); });
  }
  mark();
  return { box: el('section', { className: 'behind', ariaLabel: 'Behind the room' }, el('div', { className: 'row tabs' }, ...tabs.map(({ b }) => b)), place), tell(now) { last = now; trace?.(now); }, open, get shown() { return shown; } };
}
