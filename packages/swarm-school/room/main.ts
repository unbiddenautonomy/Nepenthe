/** The room: one field, two clocks, and a Play button. Nothing learns and nothing runs on the GPU until Play, Teach or Race is pressed. */
import { frameOf, type Body } from '../core/body.ts';
import { packBrain, unpackBrain, weightsIn } from '../core/brain.ts';
import { MAIN as METHOD, type Setup, type Swarm } from '../core/engine.ts';
import { floorHeight, FLOORS, groundOf, type Floor } from '../core/ground.ts';
import { EXAM, passes } from '../core/exam.ts';
import { FOOD } from '../core/food.ts';
import { courseKey, layOut } from '../core/hurdles.ts';
import { brainOf } from '../core/learners.ts';
import { readLink, writeLink, type LinkBrain } from '../core/link.ts';
import { GAIT } from '../core/gait.ts';
import type { Racer } from '../core/race.ts';
import { PLACE, STEP, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { Walker } from '../core/walker.ts';
import { FREE, isFree, SHOVE, shovesOf, worldOf, type World } from '../core/world.ts';
import type { View } from '../gpu/field.ts';
import { GpuEngine } from '../gpu/engine.ts';
import { BUDGET, TWIN_BUDGET } from '../gpu/budget.ts';
import { Lesson, Pace, WATCH, type Pair, type Showing, type LessonOptions } from '../gpu/scheduler.ts';
import type { RemoteSwarm } from '../twin/remote.ts';
import type { Generation } from '../core/run.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import { homeOf, lessonId, recordedOf, type Kind } from '../zoo/lesson.ts';
import { DistanceChart, drawCurves, percent } from './charts.ts';
import { courseOf, CoursePanel, lineUp } from './course.ts';
import { dress } from './dress.ts';
import type { OpenWall } from './evolve.ts';
import type { Editor } from './editor.ts';
import type { EffectsPanel } from './effects.ts';
import { FoodPanel, isPractice, worthWords } from './food.ts';
import { GaitPanel, GRAPH_NAMES } from './gait.ts';
import { Instruments } from './instruments.ts';
import { LESSONS } from './lessons.ts';
import { fade, FLOOR_NAMES, readInk, SEED, SIZE, SWARMS, TIME, TOUCH } from './look.ts';
import { html, svg } from './make.ts';
import type { ToProject } from '../../../src/lib/messages.ts';
import type { Scene } from './panels.ts';
import { drawPlainly, drawSwarm } from './plain-field.ts';
import { RaceView } from './race-view.ts';
import type { OpenBoard } from './board.ts';
import { Recording } from './recording.ts';
import { fetchSetting, readSetting } from './setting.ts';
import { joined } from './site.ts';
import { nearest, placeOf, Traces } from './solo.ts';
import { cpuPair, examinerFor, gpuPair, measure, note, openGpu, player, swarmsFor, twinSpeed, type Stage, type Swarms } from './stage.ts';
import { canDo, sensesFor, WORDS, type Task } from './task.ts';
import { Wall } from './wall.ts';
import { changes, floorWords, settingOf } from './words.ts';
import { WorldPanel, type Lives } from './world.ts';

export interface Room { readonly lesson: Lesson | Recording | null; readonly stage: Stage; readonly race: RaceView | null; readonly board: OpenBoard | null; /** The wall of bodies that evolve. */ readonly evolved: OpenWall | null; /** The creature that is followed alone. */ readonly solo: number | null; /** The one that walks on. */ readonly walker: Walker; /** Teaches from the middle of another lesson, so that a check need not wait for its beginning. */ goOn(from: NonNullable<LessonOptions['from']>): Promise<void>; readonly gait: GaitPanel }
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T, button = (id: string) => $<HTMLButtonElement>(id);
const play = button('play'), again = button('again'), racing = button('race'), back = button('back'), share = button('share'), watch = button('watch'), follow = button('follow'), another = button('another'), restart = button('restart'), shoving = button('shove'), short = $<HTMLInputElement>('short'), dial = $<HTMLFieldSetElement>('dial'), floors = $<HTMLFieldSetElement>('floors'), zoo = $<HTMLFieldSetElement>('zoo');
const field = $('field'), strip = $('swarm'), plain = $<HTMLCanvasElement>('plain'), crowd = $<HTMLCanvasElement>('crowd'), time = $<HTMLInputElement>('time'), tilt = $<HTMLInputElement>('tilt');
/** A distance to one place, with a real minus sign, and no minus before nothing. */
const lengths = (n: number) => n.toFixed(1).replace(/^-0\.0$/, '0.0').replace('-', '−');
const say = (id: string, text: string) => { const at = $(id); if (at.textContent !== text) at.textContent = text; }, count = (n: number) => n.toLocaleString('en-GB');
/** What the site has asked for: less motion, and that nothing runs for now. */
let calm = false, resting = false;
const less = matchMedia('(prefers-reduced-motion: reduce)'), still = { get matches() { return calm || less.matches; } }, narrow = matchMedia(`(max-width: ${SIZE.wideFrom - 1}px)`);

/** The creature on the field, and the world that the visitor chose for it. The replay may still be in the world before it. */
let body: Body = house[0]!, frame = frameOf(body), ground = groundOf({ kind: 'flat' }), lives: Lives = { limits: likeAnAnimal(house[0]!.id), pull: null };
/** The same world as the rest of the code takes it. */
const chosen = (): World => worldOf(ground, lives.limits, lives.pull);
/** What its creatures learn to do. */
let task: Task = 'walk';
/** The recorded lesson to show, if it is not that of a setting: the one with a change in it, with food, or with a course. The curve of the lesson before this one, which stays as a pale line. */
let special: 'lame' | 'food' | 'course' | null = null, before: readonly Generation[] = [];
/** The brain that a link brought, until a swarm here has learned something. */
let guest: LinkBrain | null = null;
/** The house creature that was picked last, which is the one to race. */
let picked: Body = body;
/** Whether anything may learn here at all, and whether the visitor asked for this creature's recorded lesson. */
let setting = readSetting(null), asked = false;
let stage: Stage, lesson: Lesson | Recording | null = null, turn = 0, race: { view: RaceView; brain: LinkBrain; world: World } | null = null, canvas = $<HTMLCanvasElement>('gpu'), swarm = 0;
/** Creature-steps a second of a device that is not measured yet. */
const GUESS = 3e5;
/** Creature-steps a second: what the lesson makes now, which it shares with the replay and the pictures, and what this device can do, once that is measured. A lesson is planned with the second one, which also says what swarms the device can carry. */
let rate = GUESS, able = 0;
/** The creature that walks on in front of the swarm, whose test starts again with each generation: the champion, or the one that is followed. It is drawn in full. */
let walker: Walker, pace: Pace;
/** A fresh one, at rest at the start. */
function stand(): void { walker = new Walker(frame, 'network', SEED); walker.live(chosen()); pace = new Pace(); camera = frame.startX; level = 0; }
/** Where the camera is on its way to the walker, and how high the floor lies there. */
let camera = 0, level = 0;
/** The test on the screen, and how far from the walk's own start it began: where the walker was then, or on the start pad nearest to it. */
let test: { of: Showing | null; gone: number; climbed: number } = { of: null, gone: 0, climbed: 0 };
stand();
/** The generation whose end has been looked at. With reduced motion only that moment is drawn, once and from the right place. */
let ended = 0;
let ink = readInk(narrow.matches), looked = 0, looking = false, drawing = false, wrote = 0, curveDrawn = '', told = 0, passed = { at: 0, work: 0 };
const curves = { exam: $<SVGSVGElement>('exam'), examNow: $('exam-now'), test: $<SVGSVGElement>('curve'), says: $('curve-text') };
const chart = new DistanceChart($('bar'), $('bar-text')), wall = new Wall($('wall'), $('tape')), counters = new Instruments($('counters')), traces = new Traces($<HTMLCanvasElement>('traces'));
const gait = new GaitPanel({ title: $('gait-title'), says: $('gait-says'), facts: $('gait-facts'), falls: $<SVGSVGElement>('falls'), graphs: $('graphs') });
/** The creature that is followed alone, the generation it belongs to, and how the last look at the scores placed it. */
let solo: { creature: number; generation: number; next: number } | null = null;

const across = () => (field.clientWidth < SIZE.wideFrom ? SIZE.narrow : SIZE.wide) * frame.length, sharp = () => Math.min(2, devicePixelRatio);
/** What the field shows, in the walker's own places. */
const view = (): View => { const wide = across(); return { x: camera - walker.gone, y: level - walker.climbed + (0.5 - SIZE.floorAt) * wide * (field.clientHeight / field.clientWidth), wide }; };
/** How high the floor lies where the camera is. The camera looks over a pit, which is as wide as this. */
const PIT = SPEC.floor.gapCells * SPEC.floor.cell, floorAhead = () => { const { ground } = walker.track, x = camera - walker.gone; return walker.climbed + Math.max(floorHeight(ground, x - PIT), floorHeight(ground, x + PIT)); };
/** What the swarm's strip shows: its test from the start line on, on the same scale as the chart. A floor that climbs or falls is shown smaller, so that all of it is in sight. */
function stripView(): View {
  const { wide, floorAt, room } = SIZE.strip, from = task === 'food' ? SIZE.grazes : SIZE.strip.from, { length, startX } = frame, tall = room * Math.max(length, ...frame.y), { ground } = walker.track, shape = strip.clientWidth / strip.clientHeight;
  const floors = Array.from({ length: wide + 1 }, (_, i) => startX + (from + i) * length).map((x) => Math.max(floorHeight(ground, x - PIT), floorHeight(ground, x + PIT))), low = Math.min(...floors), high = Math.max(...floors) - low;
  const across = Math.max(wide * length, ((high + tall) / (1 - floorAt)) * shape);
  return { x: startX + from * length + across / 2, y: low + (0.5 - floorAt) * (across / shape), wide: across };
}
/** Marks the start, and every distance at which a lamp stands on the wall. */
function mark({ x, wide }: View): void { marks.forEach((m, i) => { m.style.left = `${(100 * ((frame.startX + i * SPEC.walk * frame.length - x) / wide + 0.5)).toFixed(2)}%`; }); }
const marks = ['Start', ...[1, 2].map((n) => String(n * SPEC.walk))].map((name) => html('i', {}, name)); $('marks').append(...marks);
const inkFor = (creatures: number) => { const { crowd: [r, g, b, a], thick, thickStar, line } = ink; return { ...ink, crowd: [r, g, b, fade(a, creatures)] as const, thick: thick * sharp(), thickStar: thickStar * sharp(), line: line * sharp() }; };
/** Slides the wall and the tape under the camera. */
function slide({ wide }: View): void { const one = (field.clientWidth * frame.length) / wide; wall.place(field.clientWidth / 2 + ((frame.startX - camera) * field.clientWidth) / wide, one, field.clientWidth); }
function fit(): void {
  for (const [box, c] of [[field, plain], [strip, canvas], [strip, crowd]] as const) { const width = Math.round(box.clientWidth * sharp()), height = Math.round(box.clientHeight * sharp()); if (c.width !== width || c.height !== height) { c.width = width; c.height = height; } }
  mark(stripView()); layStrip();
  if (race) drawRace(race.view); else if (lesson?.showing) draw(true); else { drawOne(); drawSwarm(crowd, frame, walker.state, stripView(), inkFor(1), walker.track); }
}

/** The lamps stand at body lengths, and two racers have two of those, so the wall is bare during a race. */
const drawRace = (one: RaceView) => one.draw(plain, ink, across(), SIZE.floorAt, sharp());
function drawOne(): void {
  const seen = view(), { food, track: { ground } } = walker, fare = task === 'food' && walker.brain ? { full: walker.full, food: food === null ? null : { x: food, y: floorHeight(ground, food) } } : null;
  slide(seen); drawPlainly(plain, frame, still.matches ? walker.state : walker.between(pace.part), seen, inkFor(1), walker.track, fare, courseOf(frame, walker.things, walker.world?.level));
}
/** Whether any of the field or the strip is on the screen. While neither is, nobody pays for their pictures. */
let seen = true;
/** With less motion there is one picture a generation, and `again` puts it back on a canvas that is seen again or has a new size. */
function draw(again = false): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (race || !replay || !showing || (still.matches && ended !== showing.generation && !again)) return;
  if (solo) traces.add(walker.at % GAIT.seen, walker.state.slice(PLACE * frame.points, PLACE * frame.points + frame.muscles));
  if (!seen && !again) return;
  drawOne();
  if (stage.kind === 'gpu' && replay instanceof GpuEngine) { stage.field.draw(replay, lesson!.shown, walker.track, stripView(), inkFor(lesson!.shown)); return; }
  if (drawing) return;
  drawing = true;
  void (replay as RemoteSwarm).state().then((state) => {
    drawing = false; if (race || lesson?.replay !== replay) return;
    drawSwarm(crowd, frame, state, stripView(), inkFor(lesson.shown), walker.track);
  });
}

/** The seed of the lesson on the screen. */
const seed = () => (lesson?.recorded ? lesson.stored.seed : SEED);
/** What stands in the way of the generation on the screen, which all of its creatures walk alike. */
function layStrip(): void {
  const generation = lesson?.showing?.generation ?? 0, level = generation ? lesson!.worldAt(generation).level : null;
  lineUp($('things'), level ? courseOf(frame, layOut(frame, courseKey(seed(), generation), level).hurdles!.things, level) : null, stripView(), strip.clientWidth / strip.clientHeight);
}

/** One creature of the swarm on the screen, where it is in its test. */
async function placeIn(replay: Swarm, creature: number): Promise<Float32Array> { const long = stride(frame); return replay instanceof GpuEngine ? replay.creature(creature) : (await (replay as RemoteSwarm).state()).slice(creature * long, (creature + 1) * long); }

/** The walker goes on by the time that has passed. With another generation on the screen it takes that one's brain, in mid-stride, and lives in that one's world. */
function walkOn(now: number): void {
  const showing = lesson?.showing;
  if (!lesson || !showing) return;
  const { generation } = showing, brain = lesson.brains.get(generation), world = lesson.worldAt(generation), practice = isPractice(task === 'food', generation);
  if (walker.world !== world || walker.practice !== practice) walker.live(world, practice);
  if (test.of !== showing) {
    // On the flat the swarm starts where the walker is. Any other floor has a start pad in each of its stretches.
    const { gone, climbed, x, track } = walker, turn = Math.round((x - frame.startX) / track.long), flat = world.ground.floor.kind === 'flat';
    layStrip(); test = still.matches ? { of: showing, gone: 0, climbed: 0 } : { of: showing, gone: gone + (flat ? x - frame.startX : turn * track.long), climbed: climbed + turn * track.climb };
  }
  if (!solo || solo.creature < 2) { if (brain && brain !== walker.brain) walker.learn(brain); walker.due = task === 'food' ? 0 : (lesson.curve[generation - 1]?.champion ?? 0); }
  if (still.matches) return;
  walker.step(pace.due(now, WATCH.atOnce)); wall.reached(walker.lengths);
  if (!solo || solo.creature < 2) gait.live(walker.falls, walker.at);
  camera += (walker.gone + walker.x - camera) * TIME.follow; level += (floorAhead() - level) * TIME.follow;
}

/** How far the replay's creatures have got, a few times a second. The chart follows from it, and with less motion the picture too: that is one a generation, at the end of its test. */
function look(): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (!replay || !showing) return;
  const over = showing.at === showing.long;
  if (!over) ended = 0;
  if (looking || (looked++ % TIME.look && !over)) return;
  looking = true;
  void (async () => {
    const now = await replay.scores(), star = solo?.creature ?? 0, picture = still.matches && over && ended !== showing.generation ? await placeIn(replay, star) : null;
    if (lesson?.replay !== replay || lesson.showing?.generation !== showing.generation) return;
    if (solo) { const { place, of, next } = placeOf(now, star); solo.next = next; if (star > 1) walker.due = over && task !== 'food' ? now[star]! : 0; say('solo-says', `${star < 2 ? 'The champion' : `Creature ${count(star + 1)}`} of generation ${count(showing.generation)} has come ${lengths(walker.lengths)} body lengths. In the test, which starts again and again around it, it is number ${count(place)} of ${count(of)}.`); }
    if (picture) { walker.become(picture, showing.at, 0, 0, courseKey(seed(), showing.generation)); wall.reached(walker.lengths); camera = walker.x; level = floorAhead(); draw(); }
    if (over) ended = showing.generation;
    if (!still.matches || over) chart.draw(now);
  })().catch(() => {}).finally(() => { looking = false; });
}

function write(now: number): void {
  if (!lesson || now - wrote < TIME.counters) return;
  const { curve, generation, showing, work, recorded } = lesson, last = recorded ? curve[(showing?.generation ?? 1) - 1] : curve.at(-1), walking = last?.walking ?? 0, judged = curve.slice(0, recorded ? (showing?.generation ?? 1) - 1 : undefined).findLast((g) => g.exam), exam = judged?.exam, ate = exam?.ate, past = exam?.past, up = ate ? ate.behind : past ? past.climbs : (exam?.upright ?? 0) / EXAM.starts, drawn = `${curve.length} ${showing?.generation} ${curve.findLast((g) => g.exam)?.generation}`;
  if (!recorded && passed.at && now > passed.at) rate = 0.7 * rate + 0.3 * ((1000 * (work - passed.work)) / (now - passed.at));
  wrote = now; passed = { at: now, work };
  signals.tell({ generation: recorded ? (showing?.generation ?? 1) : generation, walking, champion: last?.champion ?? 0 }, now);
  if (task === 'food' && showing) { larder.write(walker, showing.generation); say('bar-is', worthWords(showing.generation)); say('long', showing.long === FOOD.lesson.steps ? 'twelve' : 'eight'); }
  if (task === 'course') { track.write(lesson.worldAt(showing?.generation ?? 1).level); track.mark(past, (Math.max(...frame.y) * field.clientWidth) / across(), SIZE.floorAt * field.clientHeight); }
  const marks = task === 'course' ? [{ value: past ? percent(past.climbs) : '–', name: 'of its height is what it climbs, in the exam' }, { value: past ? percent(past.ducks) : '–', name: exam && passes(exam) ? 'of its height is what it ducks to: good at both' : 'of its height is what it ducks to' }] : task === 'food' ? [{ value: ate ? percent(ate.behind) : '–', name: 'of the food behind it, in the exam' }, { value: ate ? percent(ate.ahead) : '–', name: exam && passes(exam) ? 'of the food ahead: it finds its food' : `of the food ahead, and ${percent(FOOD.exam.share)} of both is enough` }] : [{ value: exam ? `${exam.upright} of ${EXAM.starts}` : '–', name: 'stay up in the exam' }, { value: exam ? lengths(exam.lengths) : '–', name: exam && passes(exam) ? 'body lengths there: a good walker' : `body lengths there, and ${EXAM.lengths} is good` }];
  if (recorded) counters.show([{ first: true, name: 'A recorded lesson, generation', value: String(showing?.generation ?? 1) }, ...marks], up);
  else counters.show([{ first: true, name: 'Generation', value: count(generation) }, { first: true, name: 'on screen', value: showing ? count(showing.generation) : 'none' }, ...marks], up);
  const far = Math.max(0, Math.round(walker.lengths)), come = still.matches ? '' : ` · the ${solo ? 'one in front' : 'champion'} has walked ${count(far)} body length${far === 1 ? '' : 's'}${walker.rose ? ` and was set on its feet ${walker.rose < 3 ? ['once', 'twice'][walker.rose - 1] : `${count(walker.rose)} times`}` : ''}`;
  if (showing && recorded) say('showing', `Showing generation ${showing.generation} of ${generation}${come} · recorded on ${new Date(`${lesson.stored.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' })}, and ${lesson.shown} of its ${count(lesson.stored.n)} creatures are worked out again on this device`);
  else if (showing) say('showing', `Showing generation ${count(showing.generation)} · the learner is at ${count(generation)}${come}${lesson.shown < swarm ? ` · ${count(lesson.shown)} of ${count(swarm)} are drawn` : ''}`);
  if (gait.measure(lesson) || drawn !== curveDrawn) {
    curveDrawn = drawn; drawCurves(curves, curve, lesson.worlds, showing?.generation ?? 0, before, task); gait.draw(lesson, Math.max(curve.length, before.length)); weigh();
    $('past').hidden = racing.disabled = share.disabled = !curve.length; follow.disabled = !showing; restart.hidden = !recorded || !lesson.over;
    time.max = String(Math.max(1, curve.length)); if (document.activeElement !== time && showing) time.value = String(showing.generation); say('past-now', time.value);
  }
  if (judged && passes(judged.exam!)) {
    const { from } = lesson.worldAt(judged.generation);
    if (told !== from) { told = from; say('spoken', `Generation ${judged.generation}. The champion ${WORDS[task].does}${lesson.worlds.length > 1 && task === 'walk' ? ' in this world' : ''}.`); }
  }
}

/** What each bar does to this creature, with the champion on screen beside it. It is fetched when somebody opens it. */
let effects: Promise<EffectsPanel> | null = null;
function weigh(): void {
  if (!$<HTMLDetailsElement>('effects').open) return;
  const at = lesson && gait.at, own = at && { generation: at.generation, values: { lengths: lesson!.curve[at.generation - 1]?.exam?.lengths ?? null, cost: at.gait.cost, air: 100 * at.gait.air }, ...lesson!.worldAt(at.generation) }, why = task !== 'walk' ? 'Nobody in these runs eats or meets a course, so your swarm has no ring here.' : ground.floor.kind !== 'flat' ? 'These runs are on the flat, so your swarm has no ring here.' : '';
  void (effects ??= import('./effects.ts').then(({ EffectsPanel }) => new EffectsPanel($('effects')))).then((panel) => { panel.show({ body, bar: its.bar, own: why ? null : own, why }); });
}

/** Draws the graphs again, also in a lesson that stands still, where no frame would. */
function redraw(): void { curveDrawn = ''; wrote = 0; write(performance.now()); }

/** Two loops of frames would run the lesson twice as fast, so there is only ever one. */
let frames = 0;
const run = () => { cancelAnimationFrame(frames); frames = requestAnimationFrame(tick); };
function tick(now: number): void {
  if (resting) return;
  if (race) {
    race.view.frame(now);
    if ((seen && !still.matches) || race.view.race.over) drawRace(race.view);
    if (race.view.race.over) { say('showing', race.view.result); say('spoken', race.view.result); show(); } else run();
    return;
  }
  if (!lesson) return;
  lesson.frame(now); walkOn(now); look(); draw(); write(now);
  if (lesson.trouble && stage.kind === 'cpu' && !lesson.recorded) { giveUp(`This device is too slow for a swarm to learn on, so here are recorded lessons.`); void begin(); return; }
  if (lesson.trouble) { tell(`Learning stopped: ${lesson.trouble.message}`); show(); return; }
  if (lesson.playing && !lesson.hidden) run(); else show();
}
const tell = (text: string) => { const at = $('notice'); at.hidden = !text; at.textContent = text; };
/** Learning rests while the page is hidden, when the site asks for it, during a race, and under a drawing sheet that covers the field. */
function rest(): void { lesson?.hide(document.hidden || resting || race !== null || $<HTMLDialogElement>('editor').matches(':modal')); show(); if (!resting && (race ? !race.view.race.over : lesson?.playing)) run(); }
function show(): void {
  restart.hidden = !lesson?.recorded || !lesson.over || race !== null; play.disabled = race !== null || (setting.level === 'recorded' && !isHouse(body)); play.textContent = lesson?.playing ? 'Pause' : 'Play';
  const live = setting.level === 'live', onGpu = stage.kind === 'gpu' && !!lesson && !lesson.recorded;
  canvas.hidden = !onGpu; crowd.hidden = onGpu;
  if (race?.view.race.over) racing.textContent = 'Race again'; else racing.replaceChildren('Race', html('span', { class: 'more' }, `\u00a0${the(rival())}`)); racing.disabled = race ? !race.view.race.over : !lesson?.curve.length && !guest;
  back.hidden = !race && !solo; back.replaceChildren('Back', html('span', { class: 'more' }, race || !solo ? '\u00a0to the swarm' : '\u00a0to all of them')); $('key').hidden = $('wall').hidden = $('tape').hidden = race !== null; $('solo').hidden = !solo || race !== null; follow.hidden = race !== null || solo !== null; say('star', solo && solo.creature > 1 ? 'The one you follow' : 'The champion: what the swarm has learned so far'); follow.disabled = !lesson?.showing; share.disabled = !race && !lesson?.curve.length && !guest;
  watch.hidden = !live || !isHouse(body) || race !== null; watch.textContent = asked ? 'Let it learn live' : 'Watch its recorded lesson';
  $('anew').hidden = !live || race !== null || !lesson || lesson.recorded || !lesson.curve.length; shoving.disabled = !lesson?.showing;
  floors.disabled = tilt.disabled = task === 'course'; its.show({ body, frame, task, ...(lesson?.recorded ? lesson.worlds[0]! : lives), recorded: !live || asked, kinds: live && !asked ? ['free', 'animal'] : recordedOf(body.id), kind: special ?? settingOf(body.id, lives) }); weigh();
  button('draw').hidden = !live; if (!live || lesson?.recorded) dial.hidden = true;
  note.write(((onGpu && lesson!.playing) || (stage.kind === 'gpu' && !!board?.running)) && !document.hidden);
}

let opening: Promise<Stage> | null = null;
/** Another device after a loss: the GPU once more, and after a second loss the twin. The room and the Board may lose the same one, and whoever notices first opens the next. */
function opener(): (losses: number) => Promise<Pair> {
  let mine = stage;
  return async (losses) => {
    if (losses && mine === stage && stage.kind === 'gpu') stage = await (opening ??= (async (): Promise<Stage> => (losses > 1 ? { kind: 'cpu', why: 'The GPU was lost twice' } : ((await openGpu(canvas)) ?? { kind: 'cpu', why: 'The GPU was lost' })))().finally(() => { opening = null; }));
    mine = stage; const at: Swarms = stage.kind === 'gpu' ? gpuPair(stage) : cpuPair();
    return { ...at, ...(stage.kind === 'gpu' ? { stepsASecond: able || GUESS, budget: BUDGET } : { stepsASecond: able || GUESS, budget: TWIN_BUDGET }) };
  };
}
/** After a loss the twin may have to carry the room's own swarm, and then it is measured and the swarm made to fit. */
function open(): (losses: number) => Promise<Pair> {
  const next = opener();
  return async (losses) => {
    const pair = await next(losses);
    if (stage.kind === 'gpu' || !losses) return pair;
    tell(`${stage.why}, so the swarm carries on on the processor.`);
    able = 0; await gauge(); swarm = held(swarms(body).offered, swarm); queueMicrotask(show);
    return { ...pair, stepsASecond: able, n: swarm };
  };
}
function forget(): void { lesson?.dispose(); lesson = null; before = []; turn++; curveDrawn = ''; told = 0; wrote = 0; solo = null; test = { of: null, gone: 0, climbed: 0 }; stand(); wall.reached(0); signals.again(); passed = { at: 0, work: 0 }; looking = drawing = false; }
/** `was` is the curve of the lesson before, which stays as a pale line. */
async function teach(n: number, was: readonly Generation[] = [], from?: LessonOptions['from']): Promise<void> {
  board?.stop(); forget(); swarm = n; before = was;
  const setup: Setup = { body, ...chosen(), brain: 'network', method: METHOD, n, seed: SEED, ...sensesFor(task) };
  const { examine, tries } = examinerFor({ body, kind: 'network', ...sensesFor(task) }); lesson = new Lesson(open(), setup, { examine: (brain, world) => examine(brain, world), tries, ...(from ? { from } : {}) });
  await lesson.start(); rest();
}
/** This creature's recorded lesson, from its first generation. */
async function recall(): Promise<void> {
  const now = settingOf(body.id, lives), kind = special ?? (now && recordedOf(body.id).includes(now) ? now : homeOf(body.id));
  if (now && now !== kind && !special) lives = setTo(kind, body.id);
  board?.stop(); forget(); const mine = turn, stored = await LESSONS[lessonId(body.id, kind)]!();
  if (mine !== turn) return;
  lesson = new Recording(player(), stored, body, ground);
  await lesson.start(); say('spoken', `A recorded lesson: ${the(body)} learns to ${WORDS[task].learns}.`); rest();
}
/** From here on nothing learns. A creature without a recorded lesson makes way for the one picked last. */
function giveUp(why: string): void { setting = { ...setting, level: 'recorded' }; tell(why); if (!isHouse(body)) put(picked, null); }
/** The short measurement, once a visit. */
async function gauge(): Promise<void> {
  if (able) return;
  if (stage.kind === 'gpu') { note.write(true); able = (await measure(stage, body)).own; note.write(false); } else able = await twinSpeed(body);
  rate = able;
}
const swarms = (of: Body) => swarmsFor(stage, of, able, setting.largest[Math.min(screen.width, screen.height) < SIZE.wideFrom ? 'phone' : 'laptop'], sensesFor(task));
/** The largest swarm on offer that is no larger than the one asked for. */
const held = (offered: readonly number[], asked: number): number => offered.filter((n) => n <= asked).at(-1) ?? offered[0]!;
/** A fresh swarm of the size that suits this device. The first one waits for the short measurement. */
async function begin(was: readonly Generation[] = []): Promise<void> {
  play.disabled = true;
  if (asked || setting.level === 'recorded') { await recall(); return; }
  if (!able) play.textContent = 'Measuring';
  await gauge();
  const { offered, opening: usual } = swarms(body), n = swarm ? held(offered, swarm) : usual;
  dial.hidden = offered.length < 2; dial.querySelectorAll('label').forEach((l) => l.remove());
  for (const size of offered) { const label = document.createElement('label'), input = document.createElement('input'); Object.assign(input, { type: 'radio', name: 'swarm', value: String(size), checked: size === n }); label.append(input, count(size)); dial.append(label); }
  await teach(n, was);
}
const isHouse = (of: Body): boolean => house.includes(of), setTo = (kind: Kind | null, id: string): Lives => ({ limits: kind === 'free' ? FREE : likeAnAnimal(id), pull: null });
function settledFor(next: Body): Lives {
  const now = settingOf(body.id, lives);
  if (next !== body && task !== 'walk') return setTo('animal', next.id);
  return next === body || !now ? { limits: lives.limits, pull: next === body ? lives.pull : null } : setTo(isHouse(next) ? homeOf(next.id) : now, next.id);
}
/** Another creature on the field, at rest and untaught. A house creature starts in its own setting, unless the visitor has made a world. A drawn one lives as the one before it did. */
function put(next: Body, brain: LinkBrain | null, on: Floor = ground.floor, how?: Lives): void {
  forget(); race = null; asked = false; special = null; if (!canDo(task, next.id)) task = 'walk'; lives = how ?? settledFor(next);
  body = next; if (isHouse(body)) picked = body;
  zoo.querySelectorAll('input').forEach((i) => { i.checked = i.value === body.id; });
  { const { eats, sees } = sensesFor(task); frame = frameOf(body, [], eats, sees); } greet(); guest = brain;
  if (floorWords(on) !== floorWords(ground.floor)) { ground = groundOf(on); floors.querySelector<HTMLInputElement>(`input[value=${on.kind}]`)!.checked = true; tilt.value = String(on.degrees ?? tilt.value); $('slope').hidden = on.kind !== 'tilt'; if (on.kind === 'tilt') readTilt(); }
  stand(); $('shared').hidden = true; dine(); for (const graph of [curves.exam, curves.test]) graph.replaceChildren(); $('past').hidden = true;
  show(); fit();
}

/** Every word and every graph that is another one for another task. */
function dine(): void {
  const eats = task === 'food', { test: title, exam, curve, is, long } = WORDS[task];
  chart.eats = eats; larder.begin(eats); if (eats) larder.write(walker, 1); track.begin(task === 'course'); if (task === 'course') track.write(null);
  say('exam-is', is); say('long', long); say('bar-is', ''); say('bar-title', title); $('exam-name').firstChild!.textContent = exam; say('curve-name', curve);
}
/** Something else to learn, which starts a new lesson, because the brain gets other senses for it. A course stands on the flat. */
function aim(at: Task): void {
  const going = lesson?.playing; task = at; put(body, null, at === 'course' ? { kind: 'flat' } : ground.floor, at === 'walk' ? lives : setTo('animal', body.id));
  if (going) void begin(); else introduce();
}
/** What the panel says before anything has run. */
function greet(): void { gait.begin(frame, chosen(), { id: body.id, kind: task === 'walk' ? settingOf(body.id, lives) : task }); }
/** The world that the brain to race and to share was last taught in. */
const taught = (): World => (lesson?.curve.length ? lesson.worldAt(lesson.curve.length) : chosen());
/** The brain to race and to share: this swarm's champion, or the one that came with the link. It has 8 bits a number, so that a link carries exactly what raced. */
async function best(): Promise<LinkBrain | null> { const champion = await lesson?.champion(); return champion ? { kind: 'network', ...packBrain(champion.brain, frame) } : guest; }
/** What stands on the field before Play. */
const introduce = () => counters.say( setting.level === 'live' ? `${called(body)}, untaught. Press Play and it learns to ${WORDS[task].learns}, on your own device.` : `${called(body)}. Press Play to watch how it learned to ${WORDS[task].learns}.`);
const the = ({ name }: Body) => `the ${name.toLowerCase()}`, called = (of: Body) => `The ${of.name.toLowerCase()}`;
/** The house creature on the other lane. In a recorded lesson a creature would meet itself, so there it is the next one. */
const rival = (): Body => (lesson?.recorded ? house[(house.indexOf(picked) + 1) % house.length]! : picked);
async function startRace(): Promise<void> {
  const [brain, { houseRacer }] = await Promise.all([race?.brain ?? best(), import('../zoo/champions.ts')]), against = rival(), names = [lesson?.recorded ? called(body) : 'Yours', called(against)] as const;
  if (!brain) return;
  // Both run under the limits that this swarm lives under now, and the house creature is one that knows limits, if there are any.
  const world = { ...(race?.world ?? (lesson?.recorded ? taught() : chosen())), ground }, { limits, pull } = world, under = { ...STEP, limits, shoves: limits.shoves ? shovesOf(SEED, 1) : null };
  const mine: Racer = { body, kind: brain.kind, brain: unpackBrain(brain), rules: { ...under, pull }, ...sensesFor(task) };
  race = { view: new RaceView(mine, { ...houseRacer(against, isFree(limits) ? 'free' : 'animal'), rules: under }, ground, names), brain, world };
  say('showing', `${names[0]} against ${the(against)}, for 8 seconds of their own time.`); rest(); fit();
}
async function copyLink(): Promise<void> {
  const brain = race?.brain ?? (await best()), { limits, pull } = race?.world ?? taught(), lived = { limits, pull };
  const link = location.href.split('#')[0] + writeLink({ floor: (race?.world.ground ?? ground).floor, points: body.points, springs: body.springs, brain: short.checked ? null : brain, ...lived, ...sensesFor(task) }), box = $<HTMLInputElement>('link');
  $('shared').hidden = false; box.value = link;
  try { await navigator.clipboard.writeText(link); say('spoken', 'The link is copied.'); share.textContent = 'Copied'; setTimeout(() => { share.textContent = 'Copy link'; }, TIME.copied); } catch { box.focus(); box.select(); say('spoken', 'The link is in the box, ready to copy.'); }
}

/** The Board, once somebody has opened it. While one of its runs goes, the room's own lesson rests. */
let board: OpenBoard | null = null;
async function openBoard(): Promise<void> {
  const at = $('board'), shut = !at.hidden, opens = button('board-open');
  at.hidden = shut; opens.setAttribute('aria-expanded', String(!shut));
  if (shut) { board?.stop(); return; }
  openPanel(null); board ??= (await import('./board.ts')).openBoard($('board-rows'), {
    creature: (isHouse(body) ? body : picked).id, examiner: examinerFor, live: setting.runs === 'live', ink: () => ink, still, resting: () => resting, open: (losses) => { boards ??= opener(); return boards(losses); },
    begins: () => { boards = null; lesson?.pause(); rest(); }, ends: show,
    carried: async (of) => { await gauge(); return swarms(of).carried; },
    speeds: async (of) => ({ gpu: stage.kind === 'gpu' ? (await measure(stage, of)).stepsASecond : null, twin: await twinSpeed(of) }),
  });
  $('board-title').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' }); $('board-title').focus({ preventScroll: true });
}
/** Puts the creature that a link holds on the field, or says what is wrong with the link. */
function bring(link: string, name: string, says: string): string {
  const read = readLink(link); if (!read.ok) return read.says;
  const { points, springs, brain, floor, limits, pull, eats, sees } = read.shared; task = eats ? 'food' : sees ? 'course' : 'walk'; put({ v: 1, id: 'shared', name, points, springs }, brain, floor, { limits, pull });
  counters.say(`${says}${brain ? ' Race it as it came, or press' : ' Press'} Play and a new swarm learns its body from nothing.`); return '';
}
/** The wall of bodies that evolve. While a run goes, the room's own lesson rests. */
let evolved: OpenWall | null = null;
async function openEvolved(): Promise<void> {
  const at = $('evolved'), shut = !at.hidden; at.hidden = shut; button('evolved-open').setAttribute('aria-expanded', String(!shut)); if (shut) { evolved?.stop(); return; }
  $('evolved-title').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' }); $('evolved-title').focus({ preventScroll: true });
  evolved ??= await (await import('./evolve.ts')).openWall($('evolved-body'), {
    live: setting.runs === 'live', begins: () => { board?.stop(); lesson?.pause(); rest(); }, ends: show, threads: Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)), ink: () => ink, still, resting: () => resting,
    take: (link) => { evolved?.stop(); bring(link, 'Evolved creature', 'This body evolved.'); field.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'center' }); play.focus({ preventScroll: true }); },
  });
}
button('evolved-open').addEventListener('click', () => void openEvolved());
let boards: ReturnType<typeof opener> | null = null;
button('board-open').addEventListener('click', () => void openBoard());

/** The Card, the Trace and the Ledger, one at a time. */
let panel: { id: string; paint: () => void } | null = null;
const scene = (): Scene => ({ body, task, lesson, engine: stage.kind === 'gpu' && !lesson?.recorded ? 'GPU' : 'processor', rate });
const panelButtons = ([['card', 'The Card'], ['trace', 'The Trace'], ['ledger', 'The Ledger']] as const).map(([id, name]) => { const opens = html('button', { type: 'button', class: 'btn', id: `${id}-open`, 'aria-expanded': 'false', 'aria-controls': 'panel' }, name); opens.addEventListener('click', () => void openPanel(panel?.id === id ? null : id)); return { id, opens }; });
$('panels').append(...panelButtons.map((b) => b.opens));
async function openPanel(id: string | null): Promise<void> {
  const chosen = id ? (await import('./panels.ts')).PANELS.find((one) => one.id === id)! : null, at = $('panel');
  panel = chosen && { id: chosen.id, paint: chosen.open($('panel-body'), scene) }; at.hidden = !chosen;
  for (const b of panelButtons) b.opens.setAttribute('aria-expanded', String(b.id === id));
  if (!chosen) return;
  if (!$('board').hidden) void openBoard();
  say('panel-title', chosen.title); $('panel-title').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'start' }); $('panel-title').focus({ preventScroll: true });
}
setInterval(() => { if (!document.hidden) panel?.paint(); }, TIME.counters);

/** Follows one creature of the generation on screen, which goes on from where it is in its test. Null is the champion again, which goes on from there. */
async function followOne(creature: number | null): Promise<void> {
  const replay = lesson?.replay, { showing } = lesson ?? {};
  if (!replay || !showing || race) return;
  const { generation, at } = showing, champion = lesson!.brains.get(generation), state = creature !== null && creature > 1 ? await placeIn(replay, creature) : null;
  if (lesson?.replay !== replay || lesson.showing?.generation !== generation || (state && !champion)) return;
  // Its generation is held, so that the creature stays the one that was picked.
  solo = creature === null ? null : { creature, generation, next: 0 }; lesson.held = solo !== null;
  if (state) { walker.become(state, at, test.gone, test.climbed, courseKey(seed(), generation)); walker.learn(brainOf(METHOD, champion!, weightsIn('network', frame), seed(), generation, creature!)); walker.due = 0; }
  show(); if (solo) { traces.begin(frame.muscles); looked = 0; look(); } if (!lesson.playing) draw();
}
/** The place in the world under a finger, and how much of the world a pixel is. */
function under(box: HTMLElement, { x, y, wide }: View, e: MouseEvent) { const { left, top, width, height } = box.getBoundingClientRect(), one = wide / width; return { x: x + (e.clientX - left - width / 2) * one, y: y - (e.clientY - top - height / 2) * one, one }; }
// It leaps about and nobody else is on the field, so a tap within a body length of it is meant for it.
field.addEventListener('click', (e) => { const { x, y, one } = under(field, view(), e); if (nearest(frame, walker.state, x, y, Math.max(frame.length, TOUCH.finger * one)) !== null) void followOne(0); });
strip.addEventListener('click', (e) => {
  const replay = lesson?.replay, at = lesson?.showing?.generation, { x, y, one } = under(strip, stripView(), e);
  if (!replay || race) return;
  void (replay as GpuEngine | RemoteSwarm).state().then((state) => {
    if (lesson?.replay !== replay || lesson.showing?.generation !== at) return;
    const found = nearest(frame, state, x, y, TOUCH.finger * one); if (found !== null) void followOne(found);
  }, () => {});
});
follow.addEventListener('click', () => { void followOne(0); back.focus(); });
another.addEventListener('click', () => { if (solo) void followOne(solo.next); });
restart.addEventListener('click', () => { lesson?.show(1); play.focus(); });

let editor: Promise<Editor> | null = null;
/** The drawing sheet's code is fetched the first time that somebody draws. */
const sheet = () => (editor ??= import('./editor.ts').then(({ Editor }) => new Editor({ sheet: $<HTMLDialogElement>('editor'), grid: $<SVGSVGElement>('grid'), says: $('draft-says'), needs: $('draft-needs'), facts: [...document.querySelectorAll<HTMLElement>('#draft-facts dd')], undo: button('undo'), remove: button('remove'), clear: button('clear'), teach: button('teach'), close: button('editor-close') }, settledFor, (drawn) => { put(drawn, null); void begin(); })));
button('draw').addEventListener('click', () => { void sheet().then((drawn) => { drawn.open(narrow.matches); rest(); }); });
$('editor').addEventListener('close', () => { button('draw').focus(); rest(); });

play.addEventListener('click', () => {
  if (!lesson) { void begin(); return; }
  if (lesson.playing) lesson.pause(); else { board?.stop(); lesson.play(); }
  rest(); say('spoken', lesson.playing ? 'Learning' : 'Paused');
});
racing.addEventListener('click', () => void startRace());
back.addEventListener('click', () => { if (race) { race = null; say('showing', lesson ? '' : 'Nothing is running.'); wrote = 0; rest(); fit(); } else { void followOne(null); follow.focus(); } });
share.addEventListener('click', () => void copyLink()); short.addEventListener('change', () => void copyLink());
/** A fresh swarm in the world that is there now. */
button('anew').addEventListener('click', () => void teach(swarm, lesson!.curve));
/** One of the two settings, which starts a new lesson, or another recorded lesson. */
function settle(kind: Kind): void {
  const watching = asked, going = watching || lesson?.playing, curve = lesson && !lesson.recorded ? lesson.curve : [];
  if (watching || setting.level === 'recorded') task = kind === 'food' || kind === 'course' ? kind : 'walk';
  put(body, null, task === 'course' ? { kind: 'flat' } : ground.floor, setTo(kind, body.id)); asked = watching; special = kind === 'free' || kind === 'animal' ? null : kind; show();
  if (going) void begin(curve); else introduce();
}
/** Something in its world changed. The learner takes it up at its next generation. */
function change(next: Lives): void {
  const was = chosen(); lives = next; lesson?.setWorld(next);
  if (lesson) say('spoken', `${changes(was, chosen()).join(', ')}, from generation ${lesson.worlds.at(-1)!.from}.`); else greet();
  redraw(); show();
}
const its = new WorldPanel({ change, start: settle, teach: aim }), larder = new FoodPanel((blind) => { walker.blind = blind; }), track = new CoursePanel();
/** One shove for the creature that is followed, from behind and from ahead in turn. */
let ahead = false;
shoving.addEventListener('click', () => { if (solo) walker.shove((ahead = !ahead) ? SHOVE.most : -SHOVE.most); });
$<HTMLDetailsElement>('world').open = !narrow.matches; $('effects').addEventListener('toggle', weigh);

/** A fresh swarm of another size, which learns at once only if the one before it was learning. */
function resize(n: number): void { const playing = lesson?.playing; dial.querySelectorAll('input').forEach((i) => { i.checked = Number(i.value) === n; }); void teach(n).then(() => { if (!playing) lesson!.pause(); show(); }); }
dial.addEventListener('change', (e) => resize(Number((e.target as HTMLInputElement).value)));
// On a narrow screen there is room for one graph at a time.
for (const graph of document.querySelectorAll<HTMLElement>('#graphs figure')) {
  const input = html('input', { type: 'radio', name: 'graph', checked: graph.dataset['graph'] === 'exam' }), pick = () => { document.querySelectorAll('#graphs figure').forEach((g) => g.classList.toggle('on', g === graph)); redraw(); };
  input.addEventListener('change', pick); if (input.checked) pick(); $('which').append(html('label', {}, input, GRAPH_NAMES[graph.dataset['graph']!]!));
}
for (const kind of FLOORS) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'floor', value: kind, checked: kind === 'flat' }); label.append(input, FLOOR_NAMES[kind]); floors.append(label);
}
for (const creature of house) {
  const tall = Math.max(...creature.points.map(([, y]) => y)), wide = Math.max(...creature.points.map(([x]) => x));
  // Its picture: every spring, and all six on one scale, so that the tent looks smaller than the camel.
  const picture = svg('svg', { viewBox: `${wide / 2 - 8} ${tall - 12.6} 16 13.2`, 'aria-hidden': 'true' }, svg('path', { d: creature.springs.map(([a, b]) => `M${creature.points[a]!.map((n, i) => (i ? tall - n : n)).join(' ')}L${creature.points[b]!.map((n, i) => (i ? tall - n : n)).join(' ')}`).join('') }));
  zoo.append(html('label', {}, html('input', { type: 'radio', name: 'creature', value: creature.id, checked: creature === body }), picture, html('span', {}, creature.name)));
}
/** Another creature. It starts to learn at once only if the one before it was learning. */
function choose(id: string): void { const next = house.find((b) => b.id === id), going = lesson?.playing; if (!next || next === body) return; put(next, null); introduce(); if (going) void begin(); }
zoo.addEventListener('change', (e) => choose((e.target as HTMLInputElement).value));
watch.addEventListener('click', () => { const on = !asked; if (on && task !== 'walk' && !recordedOf(body.id).includes(task)) task = 'walk'; put(body, null); asked = on; if (on && task !== 'walk') special = task; if (on) void begin(); else { show(); introduce(); } });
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
  ground = groundOf(floor); lesson?.setWorld({ ground }); redraw();
  if (lesson) say('spoken', `${floorWords(floor)}, from generation ${lesson.worlds.at(-1)!.from}.`); else { stand(); fit(); }
}
floors.addEventListener('change', lay); tilt.addEventListener('input', readTilt); tilt.addEventListener('change', lay);
time.addEventListener('input', () => { say('past-now', time.value); });
time.addEventListener('change', () => { lesson?.show(Number(time.value)); });
again.addEventListener('click', () => { note.write(false); location.reload(); });
document.addEventListener('visibilitychange', rest);
addEventListener('pagehide', () => note.write(false));
addEventListener('hashchange', () => location.reload());

/** For the acceptance run, which looks at the lesson and not only at the words about it. */
(globalThis as unknown as { room: Room }).room = { get lesson() { return lesson; }, get stage() { return stage; }, get race() { return race?.view ?? null; }, get board() { return board; }, get evolved() { return evolved; }, get solo() { return solo?.creature ?? null; }, get walker() { return walker; }, gait, goOn: (from) => teach(swarm, [], from) };
const wear = dress($('dress'), () => { ink = readInk(narrow.matches); fit(); });

/** What the site may ask. None of it starts a lesson: only the visitor's Play does. */
function obey(message: ToProject): void {
  if (message.type === 'pause' || message.type === 'resume') { resting = message.type === 'pause'; if (resting) board?.stop(); rest(); }
  if (message.type !== 'control') return;
  const { name, value } = message;
  if (name === 'creature') choose(String(value));
  if (name === 'floor') { const tool = [...floors.querySelectorAll('input')].find((i) => i.value === value); if (tool && task !== 'course') { tool.checked = true; lay(); } }
  if (name === 'swarm' && typeof value === 'number') { if (lesson instanceof Lesson) { const n = held(swarms(body).offered, value); if (n !== swarm) resize(n); } else swarm = held(SWARMS, value); }
}
/** The site greets the room as soon as it has loaded. The look is taken up at once, and the rest waits until the room is ready. */
let ready = false; const waiting: ToProject[] = [];
const signals = joined((message) => {
  if (message.type === 'hello') { calm = message.reducedMotion; wear(message.theme); } else if (ready) obey(message); else waiting.push(message);
});
// A wide screen shows graphs that a narrow one hid, and a hidden graph is not drawn.
narrow.addEventListener('change', () => { ink = readInk(narrow.matches); fit(); redraw(); });
new ResizeObserver(fit).observe(field);
const sight = new Set<Element>(), eye = new IntersectionObserver((all) => { for (const { target, isIntersecting } of all) if (isIntersecting) sight.add(target); else sight.delete(target); const was = seen; seen = sight.size > 0; if (seen && !was) fit(); }); eye.observe(field); eye.observe(strip);
dine(); greet();
setting = await fetchSetting();
const died = note.read(), gpu = died || setting.level === 'recorded' ? null : await openGpu(canvas);
stage = gpu ?? { kind: 'cpu', why: died ? 'This page closed without warning while the GPU was at work' : 'This browser offers no WebGPU' };
introduce();
if (setting.level === 'recorded') { giveUp('Nothing learns here for now. These are recorded lessons, worked out again on your device as you watch.'); }
else if (stage.kind === 'cpu') { tell(`${stage.why}, so the swarm learns on the processor.`); again.hidden = !died; }
if (location.hash.startsWith('#s=')) { const wrong = bring(location.hash, 'Shared creature', 'A creature that somebody shared.'); if (wrong) counters.say(`${wrong} So here is ${the(body)}. Press Play and ${setting.level === 'live' ? 'it learns to walk, on your own device' : 'watch how it learned to walk'}.`); }
show();
ready = true; waiting.forEach(obey);
