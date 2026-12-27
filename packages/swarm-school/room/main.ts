/** The room: one field, two clocks, and a Play button. Nothing learns and nothing runs on the GPU until Play is pressed. */
import { frameOf } from '../core/body.ts';
import type { Setup } from '../core/engine.ts';
import { floorHeight, FLOORS, groundOf, type Floor, type Ground } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import type { View } from '../gpu/field.ts';
import { GpuEngine } from '../gpu/engine.ts';
import { BUDGET, TWIN_BUDGET } from '../gpu/budget.ts';
import { Lesson, type Pair } from '../gpu/scheduler.ts';
import type { RemoteSwarm } from '../twin/remote.ts';
import { dog } from '../zoo/dog.ts';
import { DistanceChart, drawCurve, floorWords } from './charts.ts';
import { fade, FLOOR_NAMES, SEED, SIZE, SWARMS, THEMES, TIME } from './placeholders.ts';
import { atRest, drawPlainly } from './plain-field.ts';
import { cpuPair, gpuPair, measure, note, openGpu, swarmsFor, type Stage } from './stage.ts';

export interface Room { readonly lesson: Lesson | null; readonly stage: Stage }
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const [play, again, dial, plain, field, mark, time, floors, tilt] = [$<HTMLButtonElement>('play'), $<HTMLButtonElement>('again'), $<HTMLFieldSetElement>('dial'), $<HTMLCanvasElement>('plain'), $('field'), $('mark'), $<HTMLInputElement>('time'), $<HTMLFieldSetElement>('floors'), $<HTMLInputElement>('tilt')];
const say = (id: string, text: string) => { const at = $(id); if (at.textContent !== text) at.textContent = text; }, count = (n: number) => n.toLocaleString('en-GB');
const still = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');

const body = dog, frame = frameOf(body), chart = new DistanceChart($('bar'), $('bar-text'));
/** The floor that the visitor chose. The replay may still be on the one before it. */
let ground = groundOf({ kind: 'flat' });
let stage: Stage, lesson: Lesson | null = null, canvas = $<HTMLCanvasElement>('gpu'), rate = 3e5, swarm = 0;
/** Where the last look at the replay found the middle of the swarm, and where the camera is on its way there. */
let middle = frame.startX, camera = frame.startX;
let theme = THEMES.light, looked = 0, looking = false, drawing = false, wrote = 0, shownBefore = 0, curveDrawn = -1, told = 0, passed = { at: 0, work: 0 };

function paint(): void {
  theme = THEMES[dark.matches ? 'dark' : 'light'];
  for (const [name, value] of Object.entries(theme)) if (typeof value === 'string') document.documentElement.style.setProperty(`--${name}`, value);
}
/** The floor on the screen. */
const underfoot = (): Ground => (lesson?.showing ? lesson.floorOf(lesson.showing.generation).ground : ground);
const view = (): View => {
  const wide = (field.clientWidth < SIZE.wideFrom ? SIZE.narrow : SIZE.wide) * frame.length;
  return { x: camera, y: floorHeight(underfoot(), camera) + (0.5 - SIZE.floorAt) * wide * (field.clientHeight / field.clientWidth), wide };
};
function fit(): void {
  const sharp = Math.min(2, devicePixelRatio), width = Math.round(field.clientWidth * sharp), height = Math.round(field.clientHeight * sharp);
  for (const c of [canvas, plain]) if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
  if (!lesson) drawPlainly(plain, frame, underfoot(), atRest(frame), view(), sharpInk(1)); else draw();
}
const sharpInk = (creatures: number) => { const sharp = Math.min(2, devicePixelRatio), { crowd: [r, g, b, a], thick, thickChampion } = theme.ink; return { ...theme.ink, crowd: [r, g, b, fade(a, creatures)] as const, thick: thick * sharp, thickChampion: thickChampion * sharp }; };

function draw(): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (!replay || !showing || (still.matches && showing.at < SPEC.world.episode)) return;
  const seen = view(), at = field.clientWidth * (0.5 + (frame.startX + SPEC.walk * frame.length - seen.x) / seen.wide);
  mark.hidden = at < 0 || at > field.clientWidth; mark.style.transform = `translateX(${at.toFixed(1)}px)`; mark.classList.toggle('left', at > field.clientWidth - SIZE.label);
  if (stage.kind === 'gpu' && replay instanceof GpuEngine) { stage.field.draw(replay, lesson!.shown, seen, sharpInk(lesson!.shown)); return; }
  if (drawing) return;
  const under = underfoot(); drawing = true;
  void (replay as RemoteSwarm).state().then((state) => { drawing = false; if (lesson?.replay === replay) drawPlainly(plain, frame, under, state, seen, sharpInk(lesson.shown)); });
}

/** How far the replay's creatures have got, a few times a second. The camera and the chart follow from it. */
function look(): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (!replay || !showing) return;
  if (showing.generation !== shownBefore) { shownBefore = showing.generation; camera = middle = frame.startX; }
  if (looking || (looked++ % TIME.look && showing.at < SPEC.world.episode)) return;
  looking = true;
  replay.scores().then((now) => {
    looking = false;
    if (lesson?.showing?.generation !== showing.generation) return;
    middle = frame.startX + now.toSorted()[now.length >> 1]! * frame.length;
    if (!still.matches || showing.at === SPEC.world.episode) chart.draw(now);
  }, () => { looking = false; });
}

function write(now: number): void {
  if (!lesson || now - wrote < TIME.counters) return;
  const { curve, generation, showing, work } = lesson, last = curve.at(-1), walking = last?.walking ?? 0;
  if (passed.at && now > passed.at) rate = 0.7 * rate + 0.3 * ((1000 * (work - passed.work)) / (now - passed.at));
  wrote = now; passed = { at: now, work };
  say('counters', `Generation ${count(generation)} · ${Math.round(100 * walking)}% walking · ${(rate / 1e6).toPrecision(2)} million creature-steps a second on this device`);
  if (showing) say('showing', `Showing generation ${count(showing.generation)} · the learner is at ${count(generation)}${lesson.shown < swarm ? ` · ${count(lesson.shown)} of ${count(swarm)} are drawn` : ''}`);
  if (curve.length !== curveDrawn) { curveDrawn = curve.length; drawCurve($('curve'), $('curve-text'), curve, lesson.floors, showing?.generation ?? 0); $('past').hidden = !curve.length; time.max = String(Math.max(1, curve.length)); if (document.activeElement !== time && showing) time.value = String(showing.generation); say('past-now', time.value); }
  if (last && walking >= 0.5) {
    const { from, ground: { floor } } = lesson.floorOf(last.generation);
    if (told !== from) { told = from; say('spoken', `Generation ${last.generation}. Half the swarm walks${lesson.floors.length > 1 ? ` on this floor: ${floorWords(floor)}` : ''}.`); }
  }
}

function tick(now: number): void {
  if (!lesson) return;
  lesson.frame(now); look();
  camera += (middle - camera) * TIME.follow;
  draw(); write(now);
  if (lesson.trouble) { tell(`Learning stopped: ${lesson.trouble.message}`); show(); return; }
  if (lesson.playing && !lesson.hidden) requestAnimationFrame(tick);
}
const tell = (text: string) => { const at = $('notice'); at.hidden = !text; at.textContent = text; };
function show(): void {
  play.disabled = false; play.textContent = lesson?.playing ? 'Pause' : 'Play';
  canvas.hidden = stage.kind !== 'gpu' || !lesson; plain.hidden = stage.kind === 'gpu' && lesson !== null;
  note.write(stage.kind === 'gpu' && !!lesson?.playing && !document.hidden);
}

/** Another device after a loss: the GPU once more, and after a second loss the twin. */
async function open(losses: number): Promise<Pair> {
  if (losses === 1 && stage.kind === 'gpu') stage = (await openGpu(canvas)) ?? { kind: 'cpu', why: 'The GPU was lost' };
  else if (losses > 1 && stage.kind === 'gpu') stage = { kind: 'cpu', why: 'The GPU was lost twice' };
  if (stage.kind === 'gpu') return { ...gpuPair(stage), stepsASecond: rate, budget: BUDGET };
  if (losses) tell(`${stage.why}, so a smaller swarm carries on on the processor.`);
  swarm = SWARMS[0]; queueMicrotask(show);
  return { ...cpuPair(), n: swarm, stepsASecond: 3e5, budget: TWIN_BUDGET };
}
async function teach(n: number): Promise<void> {
  lesson?.dispose();
  swarm = n; curveDrawn = -1; told = 0; shownBefore = 0; passed = { at: 0, work: 0 }; looking = drawing = false;
  const setup: Setup = { body, ground, brain: 'network', method: 'es', n, seed: SEED };
  lesson = new Lesson(open, setup);
  await lesson.start(); show(); requestAnimationFrame(tick);
}

play.addEventListener('click', async () => {
  if (lesson) { if (lesson.playing) lesson.pause(); else { lesson.play(); requestAnimationFrame(tick); } show(); say('spoken', lesson.playing ? 'Learning' : 'Paused'); return; }
  play.disabled = true; play.textContent = 'Measuring';
  if (stage.kind === 'gpu') { note.write(true); rate = await measure(stage, body); }
  const { offered, opening } = swarmsFor(stage, body, rate);
  if (offered.length > 1) {
    dial.hidden = false;
    for (const n of offered) { const label = document.createElement('label'), input = document.createElement('input'); Object.assign(input, { type: 'radio', name: 'swarm', value: String(n), checked: n === opening }); label.append(input, count(n)); dial.append(label); }
  }
  await teach(opening);
});
dial.addEventListener('change', (e) => { const playing = lesson?.playing; void teach(Number((e.target as HTMLInputElement).value)).then(() => { if (!playing) lesson!.pause(); show(); }); });
for (const kind of FLOORS) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'floor', value: kind, checked: kind === 'flat' }); label.append(input, FLOOR_NAMES[kind]); floors.append(label);
}
tilt.min = String(-SPEC.floor.steepest); tilt.max = String(SPEC.floor.steepest);
function readTilt(): Floor {
  const floor = { kind: 'tilt', degrees: Number(tilt.value) } as const, words = floorWords(floor).replace('Tilt ', '');
  say('tilt-now', words); tilt.setAttribute('aria-valuetext', words);
  return floor;
}
/** Lays the floor that the two tools say. The learner takes it up at its next generation. */
function lay(): void {
  const kind = floors.querySelector<HTMLInputElement>('input:checked')!.value as Floor['kind'], floor = kind === 'tilt' ? readTilt() : { kind };
  $('slope').hidden = kind !== 'tilt';
  if (floorWords(floor) === floorWords(ground.floor)) return;
  ground = groundOf(floor); lesson?.setGround(ground); curveDrawn = -1;
  if (lesson) say('spoken', `${floorWords(floor)}, from generation ${lesson.floors.at(-1)!.from}.`); else fit();
}
floors.addEventListener('change', lay); tilt.addEventListener('input', readTilt); tilt.addEventListener('change', lay);
time.addEventListener('input', () => { say('past-now', time.value); });
time.addEventListener('change', () => { lesson?.show(Number(time.value)); });
again.addEventListener('click', () => { note.write(false); location.reload(); });
document.addEventListener('visibilitychange', () => { if (!lesson) return; lesson.hide(document.hidden); show(); if (!document.hidden && lesson.playing) requestAnimationFrame(tick); });
addEventListener('pagehide', () => note.write(false));
dark.addEventListener('change', () => { paint(); fit(); });

/** For the acceptance run, which looks at the lesson and not only at the words about it. */
(globalThis as unknown as { room: Room }).room = { get lesson() { return lesson; }, get stage() { return stage; } };
paint();
new ResizeObserver(fit).observe(field);
const died = note.read(), gpu = died ? null : await openGpu(canvas);
stage = gpu ?? { kind: 'cpu', why: died ? 'This page closed without warning while the GPU was at work' : 'This browser offers no WebGPU' };
if (stage.kind === 'cpu') { tell(`${stage.why}, so a smaller swarm learns on the processor.`); again.hidden = !died; }
show();
