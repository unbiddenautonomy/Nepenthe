/**
 * The wall of bodies that evolve: sixteen places, one for each kind of body, and the best of each kind walks in its
 * place. It opens as a recorded run, which can go on here or start again from nothing. Both are fetched when somebody
 * opens the wall. The lessons run in threads of their own on the processor, with or without a GPU.
 */
import { frameOf, type Body } from '../core/body.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import { EXAM, passes } from '../core/exam.ts';
import { groundOf } from '../core/ground.ts';
import { readLink, writeLink } from '../core/link.ts';
import { SPEC } from '../core/spec.ts';
import { Walker } from '../core/walker.ts';
import { worldOf } from '../core/world.ts';
import { Pace } from '../gpu/scheduler.ts';
import type { Raised } from '../twin/raise.ts';
import type { Lesson } from '../twin/raiser.ts';
import { BREED, Breeding, bodyOf, KINDS, lessonFor, seedOf, SHAPES, type Child, type StoredWall } from '../zoo/breed.ts';
import { likeAnAnimal } from '../zoo/house.ts';
import { html, svg } from './make.ts';
import { SIZE, TIME, type RoomInk, type Still } from './look.ts';
import { drawPlainly } from './plain-field.ts';

export interface Host {
  /** Whether anything may learn here at all. The room's own lesson makes way for it. */
  live: boolean; begins: () => void; ends: () => void;
  /** How many threads this device can spare. */
  threads: number;
  /** Puts a creature that a link holds on the room's own field. */
  take: (link: string) => void;
  ink: () => RoomInk; still: Still; resting: () => boolean;
}
export interface OpenWall { stop(): void; readonly running: boolean; readonly run: Breeding }

const { episode, dt } = SPEC.world, limits = likeAnAnimal('evolved'), world = worldOf(groundOf({ kind: 'flat' }), limits), count = (n: number) => n.toLocaleString('en-GB'), { most } = BREED.feet;
const SHAPE_NAMES: Record<(typeof SHAPES)[number], string> = { low: 'Low and long', long: 'Longer than tall', square: 'As tall as long', tall: 'Taller than long' }, feetIn = (n: number) => `${n}${n === most ? '+' : ''} feet`;
const plural = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? '' : 's'}`;
/** One place on the wall. */
interface Place { at: number | null; button: HTMLButtonElement; canvas: HTMLCanvasElement; says: HTMLElement; walker: Walker | null; camera: number; brain: Float32Array | null }

/** A body at rest, as it was drawn. */
function still({ points, springs }: Pick<Child, 'points' | 'springs'>): SVGSVGElement {
  const tall = Math.max(...points.map((p) => p[1])), wide = Math.max(...points.map((p) => p[0])), lines = (muscle: 0 | 1) => springs.filter((s) => s[2] === muscle).map(([a, b]) => `M${points[a]![0]} ${tall - points[a]![1]}L${points[b]![0]} ${tall - points[b]![1]}`).join('');
  return svg('svg', { viewBox: `${wide / 2 - 8} ${tall - 14.6} 16 15.2`, 'aria-hidden': 'true' }, svg('path', { d: lines(1) }), svg('path', { class: 'bones', d: lines(0) }));
}

export async function openWall(into: HTMLElement, host: Host): Promise<OpenWall> {
  const stored = (await import('../zoo/wall.json')).default as unknown as StoredWall, { against } = stored, percent = (share: number) => `${Math.round(100 * share)}%`, day = new Date(`${stored.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' });
  let run = new Breeding(stored.seed), recorded = true, picked: string | null = null, crew: { thread: Worker; at: number | null }[] = [], spent = 0, since = 0, before = 0;
  /** The champion of each body that has a place. */
  const brains = new Map<number, Float32Array>(), pace = new Pace();
  const says = html('p', { role: 'status' }), go = html('button', { type: 'button', class: 'btn' }, 'Go on from here'), fresh = html('button', { type: 'button', class: 'btn' }, 'Start again from nothing'), one = html('div', { id: 'evolved-one' });
  const places = new Map<string, Place>(KINDS.map((kind) => {
    const canvas = html('canvas', { 'aria-hidden': 'true' }), words = html('span'), button = html('button', { type: 'button', 'aria-pressed': 'false', 'data-kind': kind }, canvas, words); button.addEventListener('click', () => pick(kind));
    return [kind, { at: null, button, canvas, says: words, walker: null, camera: 0, brain: null }];
  }));
  const rows = SHAPES.map((shape) => html('div', { role: 'group', 'aria-label': SHAPE_NAMES[shape] }, html('h3', {}, SHAPE_NAMES[shape]), ...KINDS.filter((kind) => kind.startsWith(shape)).map((kind) => places.get(kind)!.button)));

  /** What the best body of a kind has come to, in a place that it may just have got. */
  function set(kind: string): void {
    const place = places.get(kind)!, at = run.places.get(kind) ?? null, feet = Number(kind.split(' ')[1]); if (at !== null && !brains.has(at)) return;
    if (at === place.at && place.says.textContent) return;
    place.at = at; place.walker = null; place.button.disabled = at === null;
    if (at === null) { place.says.replaceChildren(html('b', {}, feetIn(feet)), ' none yet'); clear(place.canvas); return; }
    const child = run.made[at]!, grade = run.grades[at]!, frame = frameOf(bodyOf(child)), walker = new Walker(frame, 'network', stored.seed), brain = brains.get(at)!, good = passes(grade);
    walker.live(world); walker.learn(brain); walker.due = (grade.lengths * episode) / EXAM.steps; if (host.still.matches) walker.step(EXAM.steps / 5);
    Object.assign(place, { walker, brain, camera: walker.gone + walker.x }); place.says.replaceChildren(html('b', {}, feetIn(feet)), good ? ` ${count(Math.round(grade.lengths))} lengths` : ' falls over'); place.button.classList.toggle('falls', !good);
    if (!recorded && running()) { place.button.classList.remove('new'); void place.button.offsetWidth; place.button.classList.add('new'); }
    if (picked === kind) show(); draw(place);
  }
  const clear = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
  function draw({ canvas, walker, camera }: Place): void {
    if (!walker) return;
    const sharp = Math.min(2, devicePixelRatio), width = Math.round(canvas.clientWidth * sharp), height = Math.round(canvas.clientHeight * sharp); if (!width) return; if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    // All of them on one scale, so that a small one looks small.
    const wide = SIZE.evolved.cells * SPEC.floor.cell, ink = host.ink();
    drawPlainly(canvas, walker.frame, host.still.matches ? walker.state : walker.between(pace.part), { x: camera - walker.gone, y: -walker.climbed + (0.5 - SIZE.evolved.floorAt) * wide * (height / width), wide }, { ...ink, thickStar: SIZE.evolved.thick * sharp, line: ink.line * sharp }, walker.track, null, null);
    // Marks on the floor show how it goes on.
    const pen = canvas.getContext('2d')!, one = width / wide, apart = SIZE.evolved.marks * SPEC.floor.cell, floor = height * (1 - SIZE.evolved.floorAt); pen.fillStyle = getComputedStyle(canvas).color;
    for (let at = Math.ceil((camera - wide / 2) / apart) * apart; at < camera + wide / 2; at += apart) pen.fillRect(width / 2 + (at - camera) * one, floor + 3 * sharp, sharp, 5 * sharp);
  }

  /** The body that was pressed: whose changed copy it is, back to a random tangle. */
  function pick(kind: string): void { picked = picked === kind ? null : kind; for (const [k, { button }] of places) button.setAttribute('aria-pressed', String(k === picked)); show(); }
  function show(): void {
    const at = picked === null ? null : places.get(picked)!.at; if (at === null) { one.replaceChildren(html('p', { class: 'soft' }, 'Press a body to see where it comes from.')); return; }
    if (!run.made[at]) return;
    const line = run.lineOf(at), grade = run.grades[at]!, take = html('button', { type: 'button', class: 'btn' }, 'Put it in the room'), shape = run.made[at]!;
    take.addEventListener('click', () => host.take(linkOf(shape, brains.get(at)!)));
    one.replaceChildren(html('h3', {}, `Body ${count(at + 1)}`), html('p', {}, `${line.length > 1 ? `It began as a random tangle, and changed ${['once', 'twice'][line.length - 2] ?? `${count(line.length - 1)} times`} since.` : 'It is a random tangle.'} In the exam its champion went ${count(Math.round(grade.lengths))} body lengths, and stayed up from ${grade.upright} of ${EXAM.starts} starts.`),
      html('ol', { class: 'line', tabindex: 0, 'aria-label': 'The bodies it comes from' }, ...line.map((child) => { const { lengths } = run.grades[child.at]!; return html('li', {}, still(child), html('span', {}, `${count(Math.round(lengths))}`, html('span', { class: 'unseen' }, ' body lengths'))); })), html('div', { class: 'row' }, take));
  }
  const linkOf = (child: Child, brain: Float32Array): string => { const body: Body = bodyOf(child); return writeLink({ floor: { kind: 'flat' }, points: body.points, springs: body.springs, brain: { kind: 'network', ...packBrain(brain, frameOf(body)) }, limits }); };

  const running = () => crew.length > 0;
  function tell(): void {
    const seconds = Math.round((spent + (running() ? performance.now() - since : 0)) / 1000), minutes = Math.floor(seconds / 60), took = `${minutes ? `${plural(minutes, 'minute')} and ` : ''}${plural(seconds % 60, 'second')}`, here = run.told - before, filled = `${run.walking} of ${KINDS.length} places have a good walker`;
    says.textContent = recorded ? `This is a recorded run of ${count(stored.upright.length)} bodies, from ${day}. ${filled}.` : `${count(run.told)} bodies have had their lesson, ${count(here)} of them here in ${took}. ${filled}.`;
    go.textContent = running() ? 'Pause' : recorded ? 'Go on from here' : 'Go on';
  }
  /** Bodies whose lessons were cut short when the run was stopped. They come first when it goes on. */
  let owed: Child[] = [];
  /** Gives a thread its next body, unless the page is hidden or has to rest. */
  function feed(of: (typeof crew)[number]): void {
    if (of.at !== null || !crew.includes(of) || document.hidden || host.resting()) return;
    const mine = run, child = owed.shift() ?? mine.next(); if (!child) return; of.at = child.at;
    of.thread.postMessage({ setup: lessonFor(child, seedOf(mine.seed, child.at)), generations: BREED.lesson.generations } satisfies Lesson);
    of.thread.onmessage = ({ data: { exam, brain } }: MessageEvent<Raised>) => {
      of.at = null; if (mine !== run || !crew.includes(of)) return;
      if (brain) brains.set(child.at, brain); if (mine.tell(child.at, exam)) set(child.kind);
      for (const at of brains.keys()) if (mine.places.get(mine.made[at]!.kind) !== at) brains.delete(at);
      tell(); crew.forEach(feed);
    };
  }
  function start(): void {
    host.begins(); recorded = false; since = performance.now(); owed = run.made.filter(({ at }) => !run.grades[at]);
    crew = Array.from({ length: host.threads }, () => ({ thread: new Worker(new URL('../twin/raiser.ts', import.meta.url), { type: 'module' }), at: null })); crew.forEach(feed); tell();
  }
  function stop(): void { if (!running()) return; spent += performance.now() - since; crew.forEach(({ thread }) => thread.terminate()); crew = []; host.ends(); tell(); }

  go.addEventListener('click', () => { if (running()) stop(); else start(); });
  fresh.addEventListener('click', () => { stop(); run = new Breeding(crypto.getRandomValues(new Uint32Array(1))[0]!); brains.clear(); spent = before = 0; picked = null; recorded = false; for (const { button } of places.values()) button.setAttribute('aria-pressed', 'false'); KINDS.forEach(set); show(); start(); });

  into.replaceChildren(
    html('p', {}, `Here the bodies evolve too. Each place holds the best body of its kind so far. A new body is a changed copy of one of these: a point or a muscle is moved, added or taken away. Each one starts with a brain that has never moved, and gets a lesson of ${BREED.lesson.generations} generations with ${BREED.lesson.n} creatures. If its champion gets further for its size than the best of its kind, it takes the place.`),
    says, ...(host.live ? [html('div', { class: 'row' }, go, fresh)] : []), html('div', { id: 'evolved-places' }, ...rows), one,
    html('p', { class: 'soft' }, `A length is how far the champion got in ${EXAM.steps * dt} seconds, in lengths of its own body. To be fair to large bodies the places go by speed for size, which is that number times the square root of the body's length. The recorded wall is the middle one of three, and it has had a second look: each of its bodies was taught ${BREED.again.lessons} times more from new seeds, and at least ${BREED.again.good} of those lessons made a good walker.`),
    html('p', { class: 'soft', id: 'evolved-against' }, `To see what evolution adds, three more runs had as many bodies that were all random tangles. Of the ${against.places} places in the three pairs, the evolved body goes further for its size in ${against.further}, and in the middle one ${against.times} times as far. ${percent(against.good)} of the evolved bodies learned to walk well, and ${percent(against.goodRandom)} of the random ones.`));
  for (const { at, link } of stored.places) { const read = readLink(link); if (read.ok && read.shared.brain) brains.set(at, unpackBrain(read.shared.brain)); }
  // The bodies follow from the seed and the marks. That takes a slow phone a second, so it is done bit by bit.
  tell(); go.disabled = fresh.disabled = true;
  for (let i = 0; i < stored.upright.length; i++) { run.next(); run.tell(i, { upright: stored.upright[i]!, lengths: stored.lengths[i]! }); if (i % 50 === 49) await new Promise((next) => setTimeout(next)); }
  stored.struck.forEach((at) => run.strike(at)); before = run.told; go.disabled = fresh.disabled = false; KINDS.forEach(set); tell(); show();

  let wrote = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick); if (host.resting() || document.hidden || !into.offsetParent) { pace.rest(); return; }
    if (running() && now - wrote > TIME.counters) { wrote = now; tell(); crew.forEach(feed); }
    if (host.still.matches) return;
    const steps = pace.due(now, EXAM.steps), { top, bottom } = into.getBoundingClientRect(); if (bottom < 0 || top > innerHeight) return;
    for (const place of places.values()) if (place.walker) { if (steps) place.walker.step(steps); place.camera += (place.walker.gone + place.walker.x - place.camera) * Math.min(1, steps / SIZE.evolved.follow); draw(place); }
  };
  requestAnimationFrame(tick); new ResizeObserver(() => { for (const place of places.values()) draw(place); }).observe(into);
  return { stop, get running() { return running(); }, get run() { return run; } };
}
