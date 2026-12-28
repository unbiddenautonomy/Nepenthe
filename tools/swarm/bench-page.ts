/**
 * The bench page: what a real GPU makes of the swarm. No test browser can stand in for one, so a person opens this on
 * their own devices. Nothing runs until the button is pressed, and no slice is planned longer than 50 milliseconds.
 */
import { brainSize } from '../../packages/swarm-school/core/brain.ts';
import { frameOf, type Body } from '../../packages/swarm-school/core/body.ts';
import type { Setup } from '../../packages/swarm-school/core/engine.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { rest, runnerFor, stateSize } from '../../packages/swarm-school/core/sim.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { FREE } from '../../packages/swarm-school/core/world.ts';
import { sliceFor, speedOf, type Speed } from '../../packages/swarm-school/gpu/bench.ts';
import { BUDGET } from '../../packages/swarm-school/gpu/budget.ts';
import { compile, GpuEngine, openDevice, roomFor } from '../../packages/swarm-school/gpu/engine.ts';
import { parity } from '../../packages/swarm-school/gpu/parity.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { benchBody } from '../../packages/swarm-school/zoo/bench-body.ts';
import { candidates } from './candidates.ts';

const { episode, dt, tick } = SPEC.world, STALL = 50, flat = groundOf({ kind: 'flat' });
/** 4,096 creatures at the speed they are watched at: the test that the plan sets for a laptop. */
const WATCHED = 4096 / dt;
/** What the learner gets of a frame while a replay is on the screen: 8 of 16.7 milliseconds. */
const SHARE = BUDGET.frame / (1000 / 60);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const millions = (n: number) => (n / 1e6 >= 100 ? (n / 1e6).toFixed(0) : (n / 1e6).toFixed(n / 1e6 >= 10 ? 1 : 2)), count = (n: number) => n.toLocaleString('en-GB'), ms = (n: number) => `${n.toFixed(1)} ms`;
const setup = (body: Body, n: number, seed = 1): Setup => ({ body, ground: flat, brain: 'network', method: 'ars', n, seed });
const pause = (time: number) => new Promise((go) => setTimeout(go, time));
const row = (table: string, cells: string[]) => { const tr = document.createElement('tr'); cells.forEach((text, i) => { const cell = document.createElement(i ? 'td' : 'th'); cell.textContent = text; tr.append(cell); }); $(table).append(tr); return tr; };
const say = (text: string) => { $('now').textContent = text; };

/** The time between frames while something runs. */
class Frames {
  #on = true; #last = 0; #gaps: number[] = [];
  constructor() { const see = (now: number) => { if (this.#last) this.#gaps.push(now - this.#last); this.#last = now; if (this.#on) requestAnimationFrame(see); }; requestAnimationFrame(see); }
  stop() { this.#on = false; const sorted = this.#gaps.toSorted((a, b) => a - b); return { frames: sorted.length, usual: sorted[sorted.length >> 1] ?? 0, longest: sorted.at(-1) ?? 0, stalled: sorted.filter((g) => g > STALL).length }; }
}

interface Row extends Speed { perturb: number; frames: ReturnType<Frames['stop']> }
async function bench() {
  const wrong: string[] = [], began = performance.now(), device = await openDevice(navigator.gpu);
  if (!device) throw new Error(navigator.gpu ? 'This browser knows WebGPU, and found no GPU that it may use.' : 'This browser does not offer WebGPU to this page.');
  device.addEventListener('uncapturederror', (e) => wrong.push(e.error.message));
  void device.lost.then((why) => { if (why.reason !== 'destroyed') wrong.push(`The device was lost: ${why.message}`); });
  // A phone that dims halfway would spoil the numbers. Not every page is allowed to ask.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  let hidden = false;
  document.addEventListener('visibilitychange', () => { hidden ||= document.hidden; });

  const { limits, adapterInfo: { vendor, architecture, description } } = device, size = brainSize('network', frameOf(benchBody)), room = roomFor(device, size);
  const compiling = performance.now(), pipelines = await compile(device), compiled = performance.now() - compiling, engine = new GpuEngine(device, pipelines);
  const about = { browser: navigator.userAgent, gpu: [vendor, architecture, description].filter(Boolean).join(' ') || 'not named', clock: engine.clock.exact ? 'its own' : 'the wait', compiled, room, invocations: limits.maxComputeInvocationsPerWorkgroup, screen: `${innerWidth} x ${innerHeight} at ${devicePixelRatio}`, cores: navigator.hardwareConcurrency };

  say('Watching an idle page');
  const still = new Frames(); await pause(700); const idle = still.stop();

  /** Makes a swarm's brains and says how long the GPU took over it. */
  const born = async (on: GpuEngine, n: number) => { await on.setup(setup(benchBody, n)); await device.queue.onSubmittedWorkDone(); const from = performance.now(); on.perturb(1); await device.queue.onSubmittedWorkDone(); return performance.now() - from; };
  // A small swarm first, and the shortest slice there is, so that nothing long is ever sent to a GPU of unknown speed.
  let perturb = await born(engine, 256), rate = (await speedOf(engine, 256, tick, 300)).stepsASecond, last = 256;
  const sizes: Row[] = [], skipped: string[] = [];
  for (const n of [1024, 4096, 16384]) {
    const first = sliceFor(rate, n);
    const why = n > room ? `not run, there is room for ${count(room)}` : first === null || (perturb * n) / last > 2 * BUDGET.most ? 'not run, it could freeze the screen' : '';
    if (why || first === null) { skipped.push(`${count(n)}: ${why}`); (row('sizes', [count(n), why]).lastChild as HTMLTableCellElement).colSpan = 3; continue; }
    say(`Running ${count(n)} creatures`);
    perturb = await born(engine, n); last = n;
    const frames = new Frames(), speed = await speedOf(engine, n, first, 2500), seen = { ...speed, perturb, frames: frames.stop() };
    rate = speed.stepsASecond; sizes.push(seen);
    row('sizes', [count(n), millions(speed.stepsASecond), ms(speed.longest), seen.frames.stalled ? `${seen.frames.stalled} of ${seen.frames.frames}` : 'none']);
  }
  const best = sizes.find((r) => r.creatures === 4096) ?? sizes.at(-1), times = (best?.stepsASecond ?? rate) / WATCHED, passes = times >= 1;
  $('headline').textContent = `${times.toFixed(times < 10 ? 1 : 0)} times watching speed`;
  $('verdict').textContent = `4,096 creatures need ${millions(WATCHED)} million creature-steps a second. This device ${best?.creatures === 4096 ? 'ran them' : 'was measured with a smaller swarm'} at ${millions(best?.stepsASecond ?? rate)} million, so it ${passes ? 'passes' : 'falls short'}.`;

  const groups: { workgroup: number; stepsASecond: number }[] = [];
  if (best) for (const workgroup of [32, 64, 128, 256].filter((w) => w <= Math.min(limits.maxComputeInvocationsPerWorkgroup, limits.maxComputeWorkgroupSizeX))) {
    say(`Trying ${workgroup} creatures to a workgroup`);
    const other = new GpuEngine(device, workgroup === 64 ? pipelines : await compile(device, workgroup), workgroup);
    await born(other, best.creatures);
    groups.push({ workgroup, stepsASecond: (await speedOf(other, best.creatures, sliceFor(best.stepsASecond, best.creatures) ?? tick, 1000)).stepsASecond });
    other.dispose();
  }
  if (best) row('more', ['Million steps a second, by workgroup size', groups.map((g) => `${g.workgroup}: ${millions(g.stepsASecond)}`).join(', ')]);

  // The second program, which adds up work and looks for falls. Nothing ends a run here, so that both programs do all of their steps.
  let limited: { stepsASecond: number; more: number } | null = null;
  if (best) {
    say('The same under limits');
    const speeds: number[] = [];
    // Turn and turn about, because a phone slows down as it warms.
    for (const on of [false, true, false, true]) {
      await engine.setup({ ...setup(benchBody, best.creatures), ...(on ? { limits: { ...FREE, energy: 1e6, shoves: true } } : {}) }); engine.perturb(1); engine.reset();
      speeds.push((await speedOf(engine, best.creatures, sliceFor(best.stepsASecond, best.creatures) ?? tick, 800)).own);
    }
    limited = { stepsASecond: (speeds[1]! + speeds[3]!) / 2, more: (speeds[0]! + speeds[2]!) / (speeds[1]! + speeds[3]!) - 1 };
    row('more', ['The same under limits', `${millions(limited.stepsASecond)} million steps a second. A step takes ${(100 * limited.more).toFixed(0)}% longer`]);
  }

  // Whole generations: brains made, episode run, scores read back, middle brain moved.
  const generations: { creatures: number; aSecond: number }[] = [];
  for (const n of [256, 1024, 4096]) {
    const slice = sliceFor(rate, n);
    if (slice === null || n > room || (1000 * n * episode) / rate > 6000) continue;
    say(`Whole generations of ${count(n)}`);
    const from = performance.now(); let done = 0;
    await train(engine, setup(benchBody, n), { generations: 200, slice, each: () => { done++; return performance.now() - from < 1500; } });
    generations.push({ creatures: n, aSecond: (1000 * done) / (performance.now() - from) });
  }
  const opening = generations.filter((g) => g.aSecond * SHARE >= 2).at(-1)?.creatures ?? 256;
  row('more', ['Whole generations a second', generations.map((g) => `${count(g.creatures)}: ${g.aSecond.toFixed(1)}`).join(', ') || 'too slow to try']);
  row('more', ['The swarm it would open with', count(opening)]);

  const dog = candidates.find((b) => b.id === 'dog')!, learners = opening >= 1024 ? 1024 : 256, slice = sliceFor(rate, learners);
  let learned = { creatures: learners, generations: 0, seconds: 0, reached: null as number | null };
  if (slice !== null) {
    const from = performance.now();
    const { generations: all, middle } = await train(engine, setup(dog, learners, 7), { generations: 100, slice, each: (g) => { say(`Teaching a dog to walk. Generation ${g.generation}, ${Math.round(100 * g.walking)}% walk`); return g.walking < 0.5 && performance.now() - from < 45_000; } }), reached = all.at(-1)!.walking >= 0.5 ? all.length : null;
    learned = { creatures: learners, generations: all.length, seconds: (performance.now() - from) / 1000, reached };
    row('more', ['Teaching a dog to walk', reached ? `${learned.seconds.toFixed(1)} seconds, ${reached} generations of ${count(learners)}` : `not in ${learned.seconds.toFixed(0)} seconds`]);
    show(dog, middle);
  }

  say('The same world on the processor'); await pause(50);
  const cpu = new CpuEngine(); await cpu.setup(setup(benchBody, 16)); cpu.perturb(1);
  let twinSteps = 0; const twinFrom = performance.now();
  while (performance.now() - twinFrom < 1200) { cpu.reset(); for (let at = 0; at < episode; at += 100) { cpu.step(100); twinSteps += 1600; } await pause(0); }
  const twin = (1000 * twinSteps) / (performance.now() - twinFrom);
  row('more', ['On the processor, one core', `${millions(twin)} million creature-steps a second`]);

  say('Comparing the GPU with the processor. The page may stand still for a few seconds'); await pause(50);
  const most = sliceFor(rate, 256, BUDGET.most) ?? tick, checks = await parity(device, pipelines, [benchBody], { most });
  row('more', ['The same answers as the processor', checks.every((c) => c.ok) ? `yes, all ${checks.length} checks pass` : `not all: ${checks.filter((c) => !c.ok).map((c) => c.name.toLowerCase()).join('. ')}`]);

  engine.dispose(); device.destroy(); void awake?.release();
  return { v: 1, about, idle, sizes, skipped, passes, times, groups, limited, generations, opening, learned, twin, checks, wrong, hidden, seconds: (performance.now() - began) / 1000 };
}
export type Report = Awaited<ReturnType<typeof bench>>;

/** Three episodes of what the swarm learned, worked out by the twin. Lines only: the room's look comes later. */
function show(body: Body, brain: Float32Array): void {
  const canvas = $<HTMLCanvasElement>('dog'), frame = frameOf(body), run = runnerFor(frame, flat, 'network'), state = new Float32Array(stateSize(frame, 1)), pen = canvas.getContext('2d')!;
  canvas.hidden = false; $('caption').hidden = false;
  const { width, height } = canvas.getBoundingClientRect(), sharp = devicePixelRatio, one = height * 0.55 / frame.length;
  canvas.width = width * sharp; canvas.height = height * sharp;
  const draw = () => {
    let centre = 0; for (let p = 0; p < frame.points; p++) centre += state[4 * p]! / frame.points;
    const at = (p: number): [number, number] => [width / 2 + (state[4 * p]! - centre) * one, height - 16 - state[4 * p + 1]! * one];
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, width, height); pen.strokeStyle = pen.fillStyle = getComputedStyle(canvas).color; pen.font = '13px system-ui, sans-serif'; pen.textAlign = 'center';
    pen.lineWidth = 1; pen.beginPath(); pen.moveTo(0, height - 15.5); pen.lineTo(width, height - 15.5); pen.stroke();
    for (let i = Math.floor((centre - width / one) / frame.length); i * frame.length < centre + width / one; i++) { const x = width / 2 + (frame.startX + i * frame.length - centre) * one; pen.fillRect(x, height - 15, 1, 5); if (i % 5 === 0) pen.fillText(String(i), x, height - 1); }
    pen.lineWidth = 3; pen.lineCap = 'round'; pen.beginPath();
    for (let s = 0; s < frame.springs; s++) { pen.moveTo(...at(frame.a[s]!)); pen.lineTo(...at(frame.b[s]!)); }
    pen.stroke();
  };
  let step = 0, episodes = 0, last = 0, owed = 0;
  rest(frame, state, 0);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { run(brain, state, 0, 0, 600); draw(); return; }
  const tock = (now: number) => {
    owed = Math.min(0.1, owed + (last ? now - last : 0) / 1000); last = now;
    for (; owed >= dt * tick; owed -= dt * tick) { if (step >= episode) { step = 0; if (++episodes === 3) return; rest(frame, state, 0); } run(brain, state, 0, step, tick); step += tick; }
    draw(); requestAnimationFrame(tock);
  };
  requestAnimationFrame(tock);
}

const asText = (r: Report): string => [
  `Swarm school bench, ${r.seconds.toFixed(0)} seconds`, `Browser: ${r.about.browser}`, `GPU: ${r.about.gpu}, timed by ${r.about.clock}. Programs compiled in ${ms(r.about.compiled)}. Screen ${r.about.screen}, ${r.about.cores} cores`,
  `Idle frames: ${ms(r.idle.usual)}`, ...r.sizes.map((s) => `${count(s.creatures)} creatures: ${millions(s.stepsASecond)} million creature-steps a second, slices of ${s.slice} steps, longest ${ms(s.longest)}, brains made in ${ms(s.perturb)}, longest frame ${ms(s.frames.longest)}, ${s.frames.stalled} of ${s.frames.frames} frames over ${STALL} ms`),
  ...r.skipped, `Test at 4,096: ${r.passes ? 'passes' : 'falls short'}, ${r.times.toFixed(2)} times watching speed`, `Workgroups: ${r.groups.map((g) => `${g.workgroup}: ${millions(g.stepsASecond)}`).join(', ')}`,
  ...(r.limited ? [`Under limits: ${millions(r.limited.stepsASecond)} million, ${(100 * r.limited.more).toFixed(1)}% more time a step`] : []), `Generations a second: ${r.generations.map((g) => `${count(g.creatures)}: ${g.aSecond.toFixed(1)}`).join(', ')}. Opening swarm ${count(r.opening)}`, `Dog: ${r.learned.reached ?? 'not reached'} of ${r.learned.generations} generations, ${r.learned.seconds.toFixed(1)} seconds, ${count(r.learned.creatures)} creatures`,
  `Twin: ${millions(r.twin)} million`, ...r.checks.map((c) => `${c.ok ? 'pass' : 'FAIL'}  ${c.name}: ${c.found}`), ...r.wrong.map((w) => `The GPU complained: ${w}`), ...(r.hidden ? ['The page was hidden for a while, so the speeds are not to be trusted.'] : []),
].join('\n');

/** The page's own store, where it has one. On claude.ai the report is kept there, and anywhere else it is copied by hand. */
interface Store { collection(path: string): { add(data: object): Promise<unknown> } }
const store = (window as unknown as { claude?: { use(name: string): Promise<Store | null> } }).claude?.use('db').catch(() => null) ?? Promise.resolve(null);
async function keep(report: Report, text: string): Promise<void> {
  const place = await Promise.race([store, pause(8000).then(() => null)]);
  try { if (!place) throw new Error('no store'); await place.collection('reports').add({ ...JSON.parse(JSON.stringify(report)), text }); $('kept').textContent = 'The numbers are saved with this page, and Claude can read them there. You do not need to copy anything.'; }
  catch { $('kept').textContent = 'The numbers could not be saved with this page. Please copy the report and paste it into the thread.'; }
}

declare global { interface Window { report?: Report } }
const start = $<HTMLButtonElement>('start');
start.addEventListener('click', async () => {
  start.disabled = true; for (const id of ['sizes', 'more']) $(id).replaceChildren(); $('results').hidden = false; $('after').hidden = true; document.body.classList.add('busy');
  try {
    const report = await bench(), text = asText(report);
    window.report = report; $('report').textContent = text; $('after').hidden = false; say(`Finished in ${report.seconds.toFixed(0)} seconds${report.hidden ? '. The page was hidden for a while, so please run it again' : ''}`);
    await keep(report, text);
  } catch (e) { $('headline').textContent = 'It could not run here'; $('verdict').textContent = e instanceof Error ? e.message : String(e); say(`${navigator.userAgent}${isSecureContext ? '' : ', not a secure page'}${window.top === window ? '' : ', inside another page'}`); }
  document.body.classList.remove('busy'); start.disabled = false; start.textContent = 'Run it again';
});
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('report').textContent ?? ''); $('copy').textContent = 'Copied'; }
  catch { getSelection()?.selectAllChildren($('report')); $('copy').textContent = 'Selected. Copy it from here'; }
});
