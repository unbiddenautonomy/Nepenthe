/** The room: one field, two clocks, and a Play button. Nothing learns and nothing runs on the GPU until Play, Teach or Race is pressed. */
import { frameOf, type Body } from '../core/body.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import type { Setup } from '../core/engine.ts';
import { floorHeight, FLOORS, groundOf, type Floor, type Ground } from '../core/ground.ts';
import { readLink, writeLink, type LinkBrain } from '../core/link.ts';
import type { Racer } from '../core/race.ts';
import { SPEC } from '../core/spec.ts';
import type { View } from '../gpu/field.ts';
import { GpuEngine } from '../gpu/engine.ts';
import { BUDGET, TWIN_BUDGET } from '../gpu/budget.ts';
import { Lesson, type Pair } from '../gpu/scheduler.ts';
import type { RemoteSwarm } from '../twin/remote.ts';
import { house } from '../zoo/house.ts';
import { DistanceChart, drawCurve, floorWords } from './charts.ts';
import { Editor } from './editor.ts';
import { LESSONS } from './lessons.ts';
import { fade, FLOOR_NAMES, SEED, SIZE, SWARMS, THEMES, TIME } from './placeholders.ts';
import { atRest, drawPlainly } from './plain-field.ts';
import { RaceView } from './race-view.ts';
import type { OpenBoard } from './board.ts';
import { Recording } from './recording.ts';
import { fetchSetting, readSetting } from './setting.ts';
import { cpuPair, gpuPair, measure, note, openGpu, player, swarmsFor, twinSpeed, type Stage, type Swarms } from './stage.ts';

export interface Room { readonly lesson: Lesson | Recording | null; readonly stage: Stage; readonly race: RaceView | null; readonly board: OpenBoard | null }
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T, button = (id: string) => $<HTMLButtonElement>(id);
const play = button('play'), again = button('again'), racing = button('race'), back = button('back'), share = button('share'), watch = button('watch'), short = $<HTMLInputElement>('short'), dial = $<HTMLFieldSetElement>('dial'), floors = $<HTMLFieldSetElement>('floors'), zoo = $<HTMLFieldSetElement>('zoo');
const field = $('field'), mark = $('mark'), plain = $<HTMLCanvasElement>('plain'), time = $<HTMLInputElement>('time'), tilt = $<HTMLInputElement>('tilt');
const say = (id: string, text: string) => { const at = $(id); if (at.textContent !== text) at.textContent = text; }, count = (n: number) => n.toLocaleString('en-GB');
const still = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)'), narrow = matchMedia(`(max-width: ${SIZE.wideFrom - 1}px)`);

/** The creature on the field, and the floor that the visitor chose. The replay may still be on the floor before it. */
let body: Body = house[0]!, frame = frameOf(body), ground = groundOf({ kind: 'flat' });
/** The brain that a link brought, until a swarm here has learned something. */
let guest: LinkBrain | null = null;
/** The house creature that was picked last, which is the one to race. */
let picked: Body = body;
/** Whether anything may learn here at all, and whether the visitor asked for this creature's recorded lesson. */
let setting = readSetting(null), asked = false;
let stage: Stage, lesson: Lesson | Recording | null = null, turn = 0, race: { view: RaceView; brain: LinkBrain; floor: Floor } | null = null, canvas = $<HTMLCanvasElement>('gpu'), rate = 3e5, swarm = 0, measured = false;
/** Where the last look at the replay found the middle of the swarm, and where the camera is on its way there. */
let middle = frame.startX, camera = frame.startX;
/** The generation whose end has been looked at. With reduced motion only that moment is drawn, once and from the right place. */
let ended = 0;
let theme = THEMES.light, looked = 0, looking = false, drawing = false, wrote = 0, shownBefore = 0, curveDrawn = -1, told = 0, passed = { at: 0, work: 0 };
const chart = new DistanceChart($('bar'), $('bar-text'));

function paint(): void {
  theme = THEMES[dark.matches ? 'dark' : 'light'];
  for (const [name, value] of Object.entries(theme)) if (typeof value === 'string') document.documentElement.style.setProperty(`--${name}`, value);
}
/** The floor on the screen. */
const underfoot = (): Ground => (lesson?.showing ? lesson.floorOf(lesson.showing.generation).ground : ground);
const across = () => (field.clientWidth < SIZE.wideFrom ? SIZE.narrow : SIZE.wide) * frame.length, sharp = () => Math.min(2, devicePixelRatio);
const view = (): View => { const wide = across(); return { x: camera, y: floorHeight(underfoot(), camera) + (0.5 - SIZE.floorAt) * wide * (field.clientHeight / field.clientWidth), wide }; };
const inkFor = (creatures: number) => { const { crowd: [r, g, b, a], thick, thickChampion } = theme.ink; return { ...theme.ink, crowd: [r, g, b, fade(a, creatures)] as const, thick: thick * sharp(), thickChampion: thickChampion * sharp() }; };
function fit(): void {
  const width = Math.round(field.clientWidth * sharp()), height = Math.round(field.clientHeight * sharp());
  for (const c of [canvas, plain]) if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
  if (race) race.view.draw(plain, theme, across(), SIZE.floorAt, sharp()); else if (lesson) draw(); else drawPlainly(plain, frame, underfoot(), atRest(frame), view(), inkFor(1));
}

function draw(): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (race || !replay || !showing || (still.matches && ended !== showing.generation)) return;
  const seen = view(), at = field.clientWidth * (0.5 + (frame.startX + SPEC.walk * frame.length - seen.x) / seen.wide);
  mark.hidden = at < 0 || at > field.clientWidth; mark.style.transform = `translateX(${at.toFixed(1)}px)`; mark.classList.toggle('left', at > field.clientWidth - SIZE.label);
  if (stage.kind === 'gpu' && replay instanceof GpuEngine) { stage.field.draw(replay, lesson!.shown, seen, inkFor(lesson!.shown)); return; }
  if (drawing) return;
  const under = underfoot(), of = frame; drawing = true;
  void (replay as RemoteSwarm).state().then((state) => { drawing = false; if (!race && lesson?.replay === replay) drawPlainly(plain, of, under, state, seen, inkFor(lesson.shown)); });
}

/** How far the replay's creatures have got, a few times a second. The camera and the chart follow from it. */
function look(): void {
  const replay = lesson?.replay, showing = lesson?.showing;
  if (!replay || !showing) return;
  const over = showing.at === SPEC.world.episode;
  if (!over) ended = 0;
  if (showing.generation !== shownBefore) { shownBefore = showing.generation; camera = middle = frame.startX; }
  if (looking || (looked++ % TIME.look && !over)) return;
  looking = true;
  replay.scores().then((now) => {
    looking = false;
    if (lesson?.replay !== replay || lesson.showing?.generation !== showing.generation) return;
    middle = frame.startX + now.toSorted()[now.length >> 1]! * frame.length;
    if (over) { ended = showing.generation; if (still.matches) camera = middle; }
    if (!still.matches || over) chart.draw(now);
  }, () => { looking = false; });
}

function write(now: number): void {
  if (!lesson || now - wrote < TIME.counters) return;
  const { curve, generation, showing, work, recorded } = lesson, last = recorded ? curve[(showing?.generation ?? 1) - 1] : curve.at(-1), walking = last?.walking ?? 0, drawn = recorded ? (showing?.generation ?? 0) : curve.length;
  if (!recorded && passed.at && now > passed.at) rate = 0.7 * rate + 0.3 * ((1000 * (work - passed.work)) / (now - passed.at));
  wrote = now; passed = { at: now, work };
  if (recorded) say('counters', `A recorded lesson of ${count(lesson.stored.n)} creatures · ${Math.round(100 * walking)}% of them walked in generation ${showing?.generation ?? 1}`);
  else say('counters', `Generation ${count(generation)} · ${Math.round(100 * walking)}% walking · ${(rate / 1e6).toPrecision(2)} million creature-steps a second on this device`);
  if (showing && recorded) say('showing', `Showing generation ${showing.generation} of ${generation} · recorded on ${new Date(`${lesson.stored.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' })}, and ${lesson.shown} of its creatures are worked out again on this device`);
  else if (showing) say('showing', `Showing generation ${count(showing.generation)} · the learner is at ${count(generation)}${lesson.shown < swarm ? ` · ${count(lesson.shown)} of ${count(swarm)} are drawn` : ''}`);
  if (drawn !== curveDrawn) {
    curveDrawn = drawn; drawCurve($('curve'), $('curve-text'), curve, lesson.floors, showing?.generation ?? 0);
    $('past').hidden = racing.disabled = share.disabled = !curve.length;
    time.max = String(Math.max(1, curve.length)); if (document.activeElement !== time && showing) time.value = String(showing.generation); say('past-now', time.value);
  }
  if (last && walking >= 0.5) {
    const { from, ground: { floor } } = lesson.floorOf(last.generation);
    if (told !== from) { told = from; say('spoken', `Generation ${last.generation}. Half the swarm walks${lesson.floors.length > 1 ? ` on this floor: ${floorWords(floor)}` : ''}.`); }
  }
}

/** Two loops of frames would run the lesson twice as fast, so there is only ever one. */
let frames = 0;
const run = () => { cancelAnimationFrame(frames); frames = requestAnimationFrame(tick); };
function tick(now: number): void {
  if (race) {
    race.view.frame(now);
    if (!still.matches || race.view.race.over) race.view.draw(plain, theme, across(), SIZE.floorAt, sharp());
    if (race.view.race.over) { say('showing', race.view.result); say('spoken', race.view.result); show(); } else run();
    return;
  }
  if (!lesson) return;
  lesson.frame(now); look();
  if (!still.matches) camera += (middle - camera) * TIME.follow;
  draw(); write(now);
  if (lesson.trouble && stage.kind === 'cpu' && !lesson.recorded) { giveUp(`This device is too slow for a swarm to learn on, so here are recorded lessons.`); void begin(); return; }
  if (lesson.trouble) { tell(`Learning stopped: ${lesson.trouble.message}`); show(); return; }
  if (lesson.playing && !lesson.hidden) run(); else show();
}
const tell = (text: string) => { const at = $('notice'); at.hidden = !text; at.textContent = text; };
/** Learning rests while the page is hidden, during a race, and under a drawing sheet that covers the field. */
function rest(): void { lesson?.hide(document.hidden || race !== null || $<HTMLDialogElement>('editor').matches(':modal')); show(); if (race ? !race.view.race.over : lesson?.playing) run(); }
function show(): void {
  play.disabled = race !== null || (setting.level === 'recorded' && !LESSONS[body.id]); play.textContent = lesson?.playing ? 'Pause' : 'Play';
  const live = setting.level === 'live', onGpu = stage.kind === 'gpu' && !!lesson && !lesson.recorded;
  canvas.hidden = !onGpu || race !== null; plain.hidden = !canvas.hidden;
  racing.textContent = race?.view.race.over ? 'Race again' : `Race ${the(rival())}`; racing.disabled = race ? !race.view.race.over : !lesson?.curve.length && !guest;
  back.hidden = !race; $('key').hidden = race !== null; share.disabled = !race && !lesson?.curve.length && !guest; if (race) mark.hidden = true;
  watch.hidden = !live || !LESSONS[body.id] || race !== null; watch.textContent = asked ? 'Let it learn live' : 'Watch its recorded lesson';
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
    return { ...at, ...(stage.kind === 'gpu' ? { stepsASecond: rate, budget: BUDGET } : { stepsASecond: 3e5, budget: TWIN_BUDGET }) };
  };
}
/** The room's own swarm is made smaller where the twin has to carry it. */
function open(): (losses: number) => Promise<Pair> {
  const next = opener();
  return async (losses) => {
    const pair = await next(losses);
    if (stage.kind === 'gpu') return pair;
    if (losses) tell(`${stage.why}, so a smaller swarm carries on on the processor.`);
    swarm = SWARMS[0]; queueMicrotask(show);
    return { ...pair, n: swarm };
  };
}
function forget(): void { lesson?.dispose(); lesson = null; turn++; curveDrawn = -1; told = 0; wrote = 0; shownBefore = 0; passed = { at: 0, work: 0 }; looking = drawing = false; }
async function teach(n: number): Promise<void> {
  board?.stop(); forget(); swarm = n;
  const setup: Setup = { body, ground, brain: 'network', method: 'es', n, seed: SEED };
  lesson = new Lesson(open(), setup);
  await lesson.start(); rest();
}
/** This creature's recorded lesson, from its first generation. */
async function recall(): Promise<void> {
  board?.stop(); forget(); const mine = turn, stored = await LESSONS[body.id]!();
  if (mine !== turn) return;
  lesson = new Recording(player(), stored, body, ground);
  await lesson.start(); say('spoken', `A recorded lesson: ${the(body)} learns to walk.`); rest();
}
/** From here on nothing learns. A creature without a recorded lesson makes way for the one picked last. */
function giveUp(why: string): void { setting = { ...setting, level: 'recorded' }; tell(why); if (!LESSONS[body.id]) put(picked, null); }
/** The short measurement, once a visit. */
async function gauge(): Promise<void> { if (stage.kind === 'gpu' && !measured) { note.write(true); rate = await measure(stage, body); measured = true; note.write(false); } }
const swarms = (of: Body) => swarmsFor(stage, of, rate, setting.largest[Math.min(screen.width, screen.height) < SIZE.wideFrom ? 'phone' : 'laptop']);
/** A fresh swarm of the size that suits this device. The first one waits for the short measurement. */
async function begin(): Promise<void> {
  play.disabled = true;
  if (asked || setting.level === 'recorded') { await recall(); return; }
  if (stage.kind === 'gpu' && !measured) play.textContent = 'Measuring';
  await gauge();
  const { offered, opening: usual } = swarms(body), n = offered.includes(swarm) ? swarm : usual;
  dial.hidden = offered.length < 2; dial.querySelectorAll('label').forEach((l) => l.remove());
  for (const size of offered) { const label = document.createElement('label'), input = document.createElement('input'); Object.assign(input, { type: 'radio', name: 'swarm', value: String(size), checked: size === n }); label.append(input, count(size)); dial.append(label); }
  await teach(n);
}
/** Another creature on the field, at rest and untaught. */
function put(next: Body, brain: LinkBrain | null, on: Floor = ground.floor): void {
  forget(); race = null; asked = false;
  body = next; if (LESSONS[body.id]) picked = body;
  zoo.querySelectorAll('input').forEach((i) => { i.checked = i.value === body.id; });
  frame = frameOf(body); guest = brain; camera = middle = frame.startX;
  if (floorWords(on) !== floorWords(ground.floor)) { ground = groundOf(on); floors.querySelector<HTMLInputElement>(`input[value=${on.kind}]`)!.checked = true; tilt.value = String(on.degrees ?? tilt.value); $('slope').hidden = on.kind !== 'tilt'; if (on.kind === 'tilt') readTilt(); }
  $('shared').hidden = mark.hidden = true; $('bar').replaceChildren(); $('curve').replaceChildren(); $('past').hidden = true;
  show(); fit();
}

/** The brain to race and to share: this swarm's champion, or the one that came with the link. It has 8 bits a number, so that a link carries exactly what raced. */
async function best(): Promise<LinkBrain | null> { const champion = await lesson?.champion(); return champion ? { kind: 'network', ...packBrain(champion.brain) } : guest; }
/** What stands on the field before Play. */
const introduce = () => say('counters', setting.level === 'live' ? `${called(body)}, untaught. Press Play and it learns to walk, on your own device.` : `${called(body)}. Press Play to watch how it learned to walk.`);
const the = ({ name }: Body) => `the ${name.toLowerCase()}`, called = (of: Body) => `The ${of.name.toLowerCase()}`;
/** The house creature on the other lane. In a recorded lesson a creature would meet itself, so there it is the next one. */
const rival = (): Body => (lesson?.recorded ? house[(house.indexOf(picked) + 1) % house.length]! : picked);
async function startRace(): Promise<void> {
  const [brain, { houseRacer }] = await Promise.all([race?.brain ?? best(), import('../zoo/champions.ts')]), against = rival(), names = [lesson?.recorded ? called(body) : 'Yours', called(against)] as const;
  if (!brain) return;
  const mine: Racer = { body, kind: brain.kind, brain: unpackBrain(brain) };
  race = { view: new RaceView(mine, houseRacer(against), ground, names), brain, floor: ground.floor };
  say('showing', `${names[0]} against ${the(against)}, for 8 seconds of their own time.`); rest(); fit();
}
async function copyLink(): Promise<void> {
  const brain = race?.brain ?? (await best());
  const link = location.href.split('#')[0] + writeLink({ floor: race?.floor ?? ground.floor, points: body.points, springs: body.springs, brain: short.checked ? null : brain }), box = $<HTMLInputElement>('link');
  $('shared').hidden = false; box.value = link;
  try { await navigator.clipboard.writeText(link); say('spoken', 'The link is copied.'); share.textContent = 'Copied'; setTimeout(() => { share.textContent = 'Copy link'; }, TIME.copied); } catch { box.focus(); box.select(); say('spoken', 'The link is in the box, ready to copy.'); }
}

/** The Board, once somebody has opened it. While one of its runs goes, the room's own lesson rests. */
let board: OpenBoard | null = null;
async function openBoard(): Promise<void> {
  const at = $('board'), shut = !at.hidden, opens = button('board-open');
  at.hidden = shut; opens.setAttribute('aria-expanded', String(!shut));
  if (shut) { board?.stop(); return; }
  board ??= (await import('./board.ts')).openBoard($('board-rows'), {
    creature: LESSONS[body.id] ? body.id : picked.id, live: setting.runs === 'live', theme: () => theme, still, open: (losses) => { boards ??= opener(); return boards(losses); },
    begins: () => { boards = null; lesson?.pause(); rest(); }, ends: show,
    offered: async (of) => { await gauge(); return stage.kind === 'gpu' ? swarms(of).offered : SWARMS.slice(0, 2); },
    speeds: async (of) => ({ gpu: stage.kind === 'gpu' ? await measure(stage, of) : null, twin: await twinSpeed(of) }),
  });
  $('board-title').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' }); $('board-title').focus({ preventScroll: true });
}
let boards: ReturnType<typeof opener> | null = null;
button('board-open').addEventListener('click', () => void openBoard());

const editor = new Editor({ sheet: $<HTMLDialogElement>('editor'), grid: $<SVGSVGElement>('grid'), says: $('draft-says'), needs: $('draft-needs'), undo: button('undo'), remove: button('remove'), clear: button('clear'), teach: button('teach'), close: button('editor-close') }, (drawn) => { put(drawn, null); void begin(); });
button('draw').addEventListener('click', () => { editor.open(narrow.matches); rest(); });
$('editor').addEventListener('close', () => { button('draw').focus(); rest(); });

play.addEventListener('click', () => {
  if (!lesson) { void begin(); return; }
  if (lesson.playing) lesson.pause(); else { board?.stop(); lesson.play(); }
  rest(); say('spoken', lesson.playing ? 'Learning' : 'Paused');
});
racing.addEventListener('click', () => void startRace());
back.addEventListener('click', () => { race = null; say('showing', lesson ? '' : 'Nothing is running.'); wrote = 0; rest(); fit(); });
share.addEventListener('click', () => void copyLink()); short.addEventListener('change', () => void copyLink());
dial.addEventListener('change', (e) => { const playing = lesson?.playing; void teach(Number((e.target as HTMLInputElement).value)).then(() => { if (!playing) lesson!.pause(); show(); }); });
for (const kind of FLOORS) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'floor', value: kind, checked: kind === 'flat' }); label.append(input, FLOOR_NAMES[kind]); floors.append(label);
}
for (const creature of house) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'creature', value: creature.id, checked: creature === body }); label.append(input, creature.name); zoo.append(label);
}
/** Another creature. It starts to learn at once only if the one before it was learning. */
zoo.addEventListener('change', (e) => { const going = lesson?.playing; put(house.find((b) => b.id === (e.target as HTMLInputElement).value)!, null); introduce(); if (going) void begin(); });
watch.addEventListener('click', () => { const on = !asked; put(body, null); asked = on; if (on) void begin(); else { show(); introduce(); } });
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
document.addEventListener('visibilitychange', rest);
addEventListener('pagehide', () => note.write(false));
addEventListener('hashchange', () => location.reload());
dark.addEventListener('change', () => { paint(); fit(); });

/** For the acceptance run, which looks at the lesson and not only at the words about it. */
(globalThis as unknown as { room: Room }).room = { get lesson() { return lesson; }, get stage() { return stage; }, get race() { return race?.view ?? null; }, get board() { return board; } };
paint();
new ResizeObserver(fit).observe(field);
setting = await fetchSetting();
const died = note.read(), gpu = died || setting.level === 'recorded' ? null : await openGpu(canvas);
stage = gpu ?? { kind: 'cpu', why: died ? 'This page closed without warning while the GPU was at work' : 'This browser offers no WebGPU' };
if (setting.level === 'recorded') { introduce(); giveUp('Nothing learns here for now. These are recorded lessons, worked out again on your device as you watch.'); }
else if (stage.kind === 'cpu') { tell(`${stage.why}, so a smaller swarm learns on the processor.`); again.hidden = !died; }
if (location.hash.startsWith('#s=')) {
  const read = readLink(location.hash);
  if (read.ok) { put({ v: 1, id: 'shared', name: 'Shared creature', points: read.shared.points, springs: read.shared.springs }, read.shared.brain, read.shared.floor); say('counters', `A creature that somebody shared.${read.shared.brain ? ' Race it as it came, or press' : ' Press'} Play and a new swarm learns its body from nothing.`); }
  else say('counters', `${read.says} So here is ${the(body)}. Press Play and ${setting.level === 'live' ? 'it learns to walk, on your own device' : 'watch how it learned to walk'}.`);
}
show();
