/**
 * What stands behind the room: the Card, the Trace and the Ledger. Every project on the site is to have the same three
 * one day, from one shared package. Until then these are plain ones, and `Panel` is all that the room knows of them.
 */
import ledger from '../board/ledger.json';
import { frameOf, type Body } from '../core/body.ts';
import { sensesOf, weightsIn } from '../core/brain.ts';
import { stepsIn } from '../core/engine.ts';
import { FOOD } from '../core/food.ts';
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
  let shown: Body | null = null, was: Task = 'walk'; const { practice, lesson: life, hunger } = FOOD, { lesson: course } = HURDLES, seconds = (steps: number) => steps * dt;
  const paint = () => {
    const { body, task } = scene(), { eats, sees } = sensesFor(task);
    if (body === shown && task === was) return;
    shown = body; was = task; const frame = frameOf(body, [], eats, sees);
    into.replaceChildren(
      facts(
        [`The ${body.name.toLowerCase()}'s brain`, `A small network of ${count(weightsIn('network', frame))} weights. It takes in ${frame.inputs}: ${METRONOME} from a metronome, ${task === 'walk' ? 'and ' : ''}the place and speed of each of its ${frame.points} points${eats ? ', how full it is and where its food lies' : sees ? ', and how near the next hurdle or bar is, how high the one and how low the other' : ''}. It keeps a mean and a spread for each ${task === 'walk' ? 'of those' : 'number about its points'}, ${count((sensesOf(frame) - frame.own) * 2)} numbers in all, so that a fast foot and a slow back count alike. They pass through ${SPEC.brain.hidden} cells, and ${frame.muscles} numbers come out, one for each muscle.`],
        ['Data', 'None. It learns from its own falls, here, after you press Play.'],
        ['How it learns', `Each generation makes a swarm of slightly different copies of one brain. ${eats ? `For ${practice.generations} generations they practise for ${seconds(practice.steps)} seconds each, with a full store and food at once, and the brain moves toward the copies that came nearer to their food. Then each copy lives for ${seconds(life.steps)} seconds on what it finds. What counts is how far ahead it gets, less up to ${hunger} body lengths a second for an empty store. Nobody tells it to go to the food.` : sees ? `For ${course.walks} generations every copy walks on the flat for ${seconds(course.steps)} seconds. Then hurdles and bars stand in its way, on a new course in every generation, and they grow harder as the champion gets past them. All that counts is how far each copy gets.` : `Every copy walks for ${seconds(episode)} seconds, and the brain moves toward the copies that got further. Nobody tells it how to walk.`}`],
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
  into.replaceChildren(facts(...names.map((name, i): [string, Node] => [name, cells[i]!])), html('p', { class: 'soft' }, `A generation is ${count(episode)} steps for every creature, and ${count(FOOD.lesson.steps)} for one that lives on what it finds. The learner cuts them into slices, short enough that the page never stalls. The replay works the generation on screen out a second time, so its scores can be held against the learner's. The same seed gives the same lesson every time on one device. Another kind of GPU may round a number another way, and then the lesson goes its own way.`));
  const paint = () => {
    const { lesson, engine, rate } = scene(), live = lesson && !lesson.recorded ? lesson : null, idle = lesson ? 'Nothing learns. This is a recorded lesson.' : 'Nothing is running.', proven = lesson?.proven, measured = (text: () => string) => (live ? (live.playing ? text() : 'Paused') : idle);
    [
      live ? count(live.generation) : idle, lesson?.showing ? count(lesson.showing.generation) : idle, live ? `${count(live.planner.length)} of ${count(stepsIn(live, live.generation))}` : idle,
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
    ['Creatures that eat', `${count(ledger.food.runs)} more runs, and ${count(ledger.food.core_hours)} hours.`],
    ['Hurdles and bars', `${count(ledger.course.runs)} more runs, and ${count(ledger.course.core_hours)} hours.`],
    ['As built and like an animal', `${count(ledger.life.runs)} more runs, and ${count(ledger.life.core_hours)} hours.`],
    ['Tests and builds', `${count(ledger.github_minutes)} minutes of the same machines.`],
    ['Days of work', count(ledger.days)],
    ['Money spent', `$${ledger.dollars}`]), html('p', { class: 'soft' }, `Counted by a tool on ${day}, from the records, the machines' own log and the history of the code.`));
  return () => {};
} };

export const PANELS: readonly Panel[] = [card, trace, book];
