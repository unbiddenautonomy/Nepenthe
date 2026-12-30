/**
 * What stands behind the room: the Card, the Trace and the Ledger. Every project on the site is to have the same three
 * one day, from one shared package. Until then these are plain ones, and `Panel` is all that the room knows of them.
 */
import ledger from '../board/ledger.json';
import { frameOf, type Body } from '../core/body.ts';
import { sensesOf, weightsIn } from '../core/brain.ts';
import { stepsIn } from '../core/engine.ts';
import { HURDLES } from '../core/hurdles.ts';
import { METRONOME, SPEC } from '../core/spec.ts';
import type { Lesson } from '../gpu/scheduler.ts';
import { html } from './make.ts';
import type { Recording } from './recording.ts';
import { sensesFor, WORDS, type Task } from './task.ts';

export interface Scene { body: Body; /** What it learns to do. */ task: Task; lesson: Lesson | Recording | null; engine: 'GPU' | 'processor'; rate: number }
/** `open` fills the panel. What it returns is called a few times a second while the panel is open. */
export interface Panel { id: string; title: string; open(into: HTMLElement, scene: () => Scene): () => void }

const { episode, dt } = SPEC.world, count = (n: number) => n.toLocaleString('en-GB');
const facts = (...list: [string, string | Node][]) => html('dl', { class: 'facts' }, ...list.map(([name, what]) => html('div', {}, html('dt', {}, name), html('dd', {}, what))));

/** Earlier work: what it is called, whose it is, and what this room took from it. */
const PRIOR: readonly (readonly [string, string, string])[] = [
  ['Simple random search provides a competitive approach to reinforcement learning', 'Mania, Guy and Recht, 2018', 'The learner: mirrored pairs, a step divided by the spread of the scores, and every sense brought to one scale. And the one-layer brain on the Board.'],
  ['Evolution strategies as a scalable alternative to reinforcement learning', 'Salimans and others, 2017', 'The rival on the Board, and noise that anybody can rebuild from its seed.'],
  ['Deep reinforcement learning at the edge of the statistical precipice', 'Agarwal and others, 2021', 'How the Board reports a handful of runs.'],
  ['ES is more than just a traditional finite-difference approximator', 'Lehman and others, 2017', 'The question whether the swarm walks as well as its champion.'],
  ['DiffTaichi: differentiable programming for physical simulation', 'Hu and others, 2019', 'The world of points and springs.'],
  ['Brax, and EvoJAX', 'Freeman and others, 2021, and Tang and others, 2022', 'Physics and evolution together on one chip, in a data centre.'],
  ['Evolving virtual creatures', 'Karl Sims, 1994', 'The lineage, and the habit of showing the odd ones.'],
];

const card: Panel = { id: 'card', title: 'The Card', open(into, scene) {
  let shown: Body | null = null, was: Task = 'walk'; const { lesson: course } = HURDLES, seconds = (steps: number) => steps * dt;
  const paint = () => {
    const { body, task } = scene(), { sees } = sensesFor(task);
    if (body === shown && task === was) return;
    shown = body; was = task; const frame = frameOf(body, [], sees);
    into.replaceChildren(
      facts(
        [`The ${body.name.toLowerCase()}'s brain`, `A small network of ${count(weightsIn('network', frame))} weights. It takes in ${frame.inputs}: ${METRONOME} from a metronome, the place and speed of each of its ${frame.points} points, which of its ${frame.feet.length} feet are down${sees ? ', and how near the next hurdle or bar is, how high the one and how low the other' : ''}. It keeps a mean and a spread for each ${task === 'walk' ? 'of those' : 'number about its points'}, ${count((sensesOf(frame) - frame.own) * 2)} numbers in all, so that a fast foot and a slow back count alike. They pass through ${SPEC.brain.hidden} cells, and ${frame.voices} numbers come out${frame.voices < frame.muscles ? ` for ${frame.muscles} muscles, because the left and the right half of the body share one brain, half a beat apart` : ', one for each muscle'}.`],
        ['Data', 'None. It learns from its own falls, here, after you press Play.'],
        ['How it learns', `Each generation makes a swarm of slightly different copies of one brain. ${sees ? `For ${course.walks} generations every copy walks on the flat for ${seconds(course.steps)} seconds. Then hurdles and bars stand in its way, on a new course in every generation, and they grow harder as the champion gets past them. Each copy is paid as it is for a walk.` : `Every copy walks for ${seconds(episode)} seconds, and the brain moves toward the copies that earned more. Nobody tells it how to walk.`}`],
        ['What a walk earns', `The pace of an animal of its height that walks without hurry, a Froude number of ${SPEC.pay.pace}, and nothing more for going faster. What the walk costs its body is taken off: the work of its muscles, muscles that never let go, hard landings, feet that hit the floor at speed or slide on it, knocks that go through the body, and muscles that change their mind all the time. A fall, or a bone that bends the wrong way, ends the run. The costs count from generation ${SPEC.pay.from} on, and in full from generation ${SPEC.pay.full}, because before it can walk all they would teach is to lie still.`],
        ['What it weighs', body.mass ? 'Each part weighs what was measured on German shepherds: the trunk most of it, and the feet hardly anything.' : 'Flesh lies along its bones and muscles, so a long part weighs more than a short one. For its size no two parts differ.'],
        ['How it is judged', WORDS[task].is],
        ['Not for', 'Any claim about real robots. A flat world of points and springs leaves out nearly everything that makes real walking hard.'],
        ['Licence', 'The code is not under an open licence. The typefaces, Inter and JetBrains Mono, are under the SIL Open Font License.']),
      html('h3', {}, 'What it is built on'),
      html('ul', { class: 'prior' }, ...PRIOR.map(([what, who, gave]) => html('li', {}, html('b', {}, what), ` ${who}. ${gave}`))));
  };
  paint(); return paint;
} };

const trace: Panel = { id: 'trace', title: 'The Trace', open(into, scene) {
  const names = ['Generation being learned', 'Generation on screen', 'Steps in one slice', 'Work in a frame', 'Speed', 'Do both clocks agree?'], cells = names.map(() => html('span'));
  into.replaceChildren(facts(...names.map((name, i): [string, Node] => [name, cells[i]!])), html('p', { class: 'soft' }, `A generation is ${count(episode)} steps for every creature. The learner cuts them into slices, short enough that the page never stalls. The replay works the generation on screen out a second time, so its scores can be held against the learner's. The same seed gives the same lesson every time on one device. Another kind of GPU may round a number another way, and then the lesson goes its own way.`));
  const paint = () => {
    const { lesson, engine, rate } = scene(), live = lesson && !lesson.recorded ? lesson : null, idle = lesson ? 'Nothing learns. This is a recorded lesson.' : 'Nothing is running.', proven = lesson?.proven, measured = (text: () => string) => (live ? (live.playing ? text() : 'Paused') : idle);
    [
      live ? count(live.generation) : idle, lesson?.showing ? count(lesson.showing.generation) : idle, live ? `${count(live.planner.length)} of ${count(stepsIn(live))}` : idle,
      measured(() => `${live!.planner.perFrame().toFixed(1)} ms on the ${engine}`), measured(() => `${(rate / 1e6).toPrecision(2)} million creature-steps a second`),
      proven ? `${proven.same ? 'Yes' : 'No'}. In generation ${count(proven.generation)} the creatures on screen scored ${proven.same ? 'exactly what' : 'something other than'} ${lesson!.recorded ? 'the record says' : 'the learner had scored'}${proven.same ? ', to the last bit' : ''}.` : lesson ? 'Known when a replay ends.' : idle,
    ].forEach((words, i) => { if (cells[i]!.textContent !== words) cells[i]!.textContent = words; });
  };
  paint(); return paint;
} };

const book: Panel = { id: 'ledger', title: 'The Ledger', open(into) {
  const day = new Date(`${ledger.counted}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' });
  into.replaceChildren(facts(
    ['GPU hours', `${ledger.gpu_hours}. The only GPU at work here is yours.`],
    ['Recording the Board', `${count(ledger.runs)} runs, which took ${count(ledger.core_hours)} hours of one processor core on GitHub's machines.`],
    ['Settling the bars', `${count(ledger.bars.runs)} more runs, and ${count(ledger.bars.core_hours)} hours.`],
    ['Hurdles and bars', `${count(ledger.course.runs)} more runs, and ${count(ledger.course.core_hours)} hours.`],
    ['Tests and builds', `${count(ledger.github_minutes)} minutes of the same machines.`],
    ['Days of work', count(ledger.days)],
    ['Money spent', `$${ledger.dollars}`]), html('p', { class: 'soft' }, `Counted by a tool on ${day}, from the records, the machines' own log and the history of the code.`));
  return () => {};
} };

export const PANELS: readonly Panel[] = [card, trace, book];
