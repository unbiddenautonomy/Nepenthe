/**
 * Record mode: a person's own pointer drives the fingertip, and every episode that finishes is kept as a demonstration.
 * The pointer is read ten times a second and rounded as a demonstration writes it, so the table here and the table
 * that replays the file do the same thing.
 */
import { asWritten, type Demo } from '../core/demo.ts';
import { tableOf } from '../core/feast/game.ts';
import { start } from '../core/layout.ts';
import { LEAD } from '../core/sides.ts';
import { SPEC, TABLE_HASH, type Lesson } from '../core/spec.ts';
import { step } from '../core/step.ts';
import { count, succeeded } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';
import { INK, LOOK } from './look.ts';
import { asFile, MANY, nextLesson, readKept, tally, WARM_UPS, WANTED, type Kept } from './record-set.ts';
import { tableView } from './table.ts';
import { button, el } from './dom.ts';

const STORE = 'robot-school.record', TICK = 1000 * SPEC.time.dt, { stepsPerMove, moves: MOST } = SPEC.time;
const ASK: Record<Lesson, string> = { A: 'Push the thali into its outline.', B: 'Push the thali into its outline, and leave the tumbler standing.', C: 'Push the thali and the spoon into their outlines, with the bowl the right way round.', D: 'Push the thali and the spoon into their outlines, and leave the tumbler standing.' };

export function recordMode(root: HTMLElement): void {
  const read = (() => { try { return localStorage.getItem(STORE); } catch { return null; } })(), first = readKept(read);
  let kept: Kept = first.kept, stored = true;
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(kept)); stored = true; } catch { stored = false; } };

  const canvas = el('canvas', { className: 'table', ariaLabel: 'The table. The pointer leads the fingertip.' }), says = el('p', { className: 'says' }), bar = el('div', { className: 'bar' }, el('i')), counts = el('div', { className: 'counts' });
  says.setAttribute('role', 'status');
  const skip = button('Skip this one', () => { pass(); next(); }), undo = button('Undo the last one', () => { kept.demos.pop(); keep(); refresh(); say('The last one is gone.'); }), save = button('Save human.json', () => void hand()), again = button('Copy instead', () => void copy());
  root.append(el('main', { className: 'record' }, canvas, el('section', {}, el('h1', {}, 'Teach by hand'), says, bar, el('div', { className: 'row' }, skip, undo), counts, el('div', { className: 'row' }, save, again), el('details', {}, el('summary', {}, 'What makes a good one'), el('ul', {}, ...[
    'Look first and decide. The clock starts when you first move.', 'One go, at an easy pace: 10 to 25 seconds. The limit is 30.', 'Never stand still. A pause teaches it to wait.', 'Keep the pointer close to the fingertip. The thread between them turns red when it is stretched.',
    'Pass the tumbler with a clear gap, on either side.', 'Push the thali from behind, through its middle. Turn the spoon by a push near one end, then slide it by a push at its middle.', 'When a push slides off line, step back behind it and carry on. Those corrections are worth having.',
  ].map((t) => el('li', {}, t)))))));

  const view = tableView(canvas);
  let lesson: Lesson = 'A', layout = 0, world: World = start('A', 0), moves: [number, number][] = [], pointer: [number, number] | null = null, held: [number, number] | null = null;
  let state: 'waiting' | 'held' | 'going' | 'over' = 'waiting', due = 0, clock = 0, over = 0, tipped = false;
  const say = (text: string) => { says.textContent = text; };

  function refresh(): void {
    const t = tally(kept.demos), warm = kept.warm < WARM_UPS;
    const line = (name: string, value: string) => el('div', {}, el('dt', {}, name), el('dd', {}, value));
    counts.replaceChildren(el('strong', {}, warm ? `Warm-up ${kept.warm + 1} of ${WARM_UPS}. These are not kept.` : `${t.done} of ${MANY} kept`), el('dl', {},
      line('The thali', `${t.of.A} of ${WANTED.A}`), line('Past the tumbler', `${t.of.B} of ${WANTED.B}`), line('Thali and spoon', `${t.of.C} of ${WANTED.C}`), line('The full tray', `${t.of.D} of ${WANTED.D}`),
      line('Went round the tumbler', `${t.left} on the left, ${t.right} on the right`), line('Took first', `the thali ${t.thali} times, the spoon ${t.spoon} times`)));
    undo.disabled = save.disabled = again.disabled = !kept.demos.length;
    if (!stored) counts.append(el('p', { className: 'warn' }, 'This browser is not keeping these. Save the file before you close the page.'));
  }
  const pass = () => { kept.layout++; keep(); };
  function next(): void {
    lesson = nextLesson(kept); layout = kept.layout; world = start(lesson, layout); moves = []; held = null; state = 'waiting'; due = 0; tipped = false;
    refresh(); say(`${ASK[lesson]} Bring the pointer to the fingertip to begin.`);
  }
  function finish(good: boolean): void {
    state = 'over';
    if (good && kept.warm < WARM_UPS) kept.warm++;
    else if (good) kept.demos.push({ v: 1, spec: TABLE_HASH, by: 'human', lesson, layout, moves, success_at: moves.length } satisfies Demo);
    const seconds = (moves.length / 10).toFixed(0);
    pass(); refresh(); over = good ? LOOK.after : LOOK.afterMiss;
    say(good ? `Done in ${seconds} seconds.` : tipped ? 'The tumbler tipped, so this one is not kept.' : 'Time ran out, so this one is not kept.');
  }

  const far = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const point = (e: PointerEvent) => { pointer = view.at(e); };
  // The pointer is followed past the table's edge too, so that a wide swing does not lose it.
  addEventListener('pointermove', point); canvas.addEventListener('pointerdown', (e) => { point(e); canvas.setPointerCapture(e.pointerId); });

  /** One hundredth of a second. The pointer is read at the start of each move, and the move is judged at its end. */
  function tick(): void {
    if (state !== 'going') return;
    if (due === 0) { const to: [number, number] = [asWritten(pointer![0]), asWritten(pointer![1])]; moves.push(to); world[AT.target] = to[0]; world[AT.target + 1] = to[1]; due = stepsPerMove; }
    step(world);
    if (--due) return;
    count(world); tipped = world[AT.tipped] === 1;
    if (tipped) finish(false); else if (succeeded(world)) finish(true); else if (moves.length >= MOST) finish(false);
  }
  let last = 0;
  function frame(now: number): void {
    const passed = Math.min(100, now - last), finger: [number, number] = [world[AT.finger]!, world[AT.finger + 1]!]; last = now;
    if (state === 'waiting' && pointer && far(pointer, finger) < LOOK.take) { state = 'held'; held = pointer; say(`${ASK[lesson]} Move when you are ready.`); }
    else if (state === 'held' && far(pointer!, held!) > LOOK.begin) { state = 'going'; clock = 0; say(ASK[lesson]); }
    else if (state === 'over' && (over -= passed) <= 0) next();
    if (state === 'going') for (clock += passed; clock >= TICK; clock -= TICK) tick();
    (bar.firstChild as HTMLElement).style.width = `${(100 * moves.length) / MOST}%`;
    view.draw(tableOf(world), (pen) => {
      if (state === 'waiting' || state === 'held') { pen.beginPath(); pen.arc(finger[0], finger[1], LOOK.take, 0, 2 * Math.PI); pen.lineWidth = LOOK.line * 1.5; pen.strokeStyle = state === 'held' ? INK.done : INK.stretched; pen.stroke(); }
      if (state !== 'going' || !pointer) return;
      const [x, y] = pointer, long = far(pointer, finger) > LEAD; pen.strokeStyle = long ? INK.stretched : INK.thread; pen.lineWidth = LOOK.line * (long ? 2 : 1); pen.beginPath(); pen.moveTo(finger[0], finger[1]); pen.lineTo(x, y); pen.stroke();
      pen.beginPath(); pen.arc(x, y, 0.008, 0, 2 * Math.PI); pen.stroke();
    });
    requestAnimationFrame(frame);
  }

  async function hand(): Promise<void> {
    const text = asFile(kept.demos), claude = (globalThis as { claude?: { use(name: string): Promise<{ save(file: { filename: string; data: string }): Promise<unknown> } | null> } }).claude;
    try {
      const saver = claude ? await claude.use('downloads') : null;
      if (saver) await saver.save({ filename: 'human.json', data: text });
      else { const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })); el('a', { href: url, download: 'human.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
      say(`Saved ${kept.demos.length} demonstrations.`);
    } catch { say('This page could not save a file here. Use Copy instead, and paste it into a file.'); }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(asFile(kept.demos)); say('Copied. Paste it into a file, or into the thread.'); } catch { say('This browser did not allow a copy.'); } };

  // What the checks read. Nothing on the page uses it.
  Object.defineProperty(globalThis, 'robotSchool', { value: { get world() { return Array.from(world); }, get state() { return state; }, get kept() { return kept; }, get lesson() { return lesson; } } });
  next(); if (first.dropped) say(`${first.dropped} demonstrations were made on a table with other rules, and are set aside. ${says.textContent}`);
  requestAnimationFrame((now) => { last = now; frame(now); });
}
