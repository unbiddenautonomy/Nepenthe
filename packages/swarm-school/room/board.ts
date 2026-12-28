/** The Board: ten questions, what recorded runs answer, and a button that makes one of those runs here. It is fetched when somebody opens it. */
import results from '../board/results.json';
import type { Results } from '../board/results.ts';
import { num, rowsOf, type Choice, type Ran, type Row } from '../board/rows.ts';
import type { Body } from '../core/body.ts';
import type { Exam } from '../core/exam.ts';
import type { Pair } from '../gpu/scheduler.ts';
import type { Judged, remoteExaminer } from '../twin/remote.ts';
import { house } from '../zoo/house.ts';
import { curveChart, stripChart } from './board-charts.ts';
import { gallery } from './gallery.ts';
import { html } from './make.ts';
import type { RoomInk, Still } from './look.ts';
import { tryRun } from './trial.ts';

export interface Host {
  /** Both swarms on this device's engine, and again after a device was lost. */
  open: (losses: number) => Promise<Pair>;
  /** Who judges the champions of a run. */
  examiner: (of: Judged) => ReturnType<ReturnType<typeof remoteExaminer>>;
  /** The swarms that this device can train, for this body. */
  carried: (body: Body) => Promise<readonly number[]>;
  /** Creature-steps a second of the GPU, or null without one, and of the twin. */
  speeds: (body: Body) => Promise<{ gpu: number | null; twin: number }>;
  /** Whether runs may be made here at all. The room's own lesson makes way for one. */
  live: boolean; begins: () => void; ends: () => void;
  creature: string; ink: () => RoomInk; still: Still; /** Whether the site has asked the room to rest. */ resting: () => boolean;
}
export interface OpenBoard { /** Gives the engine back to the room. */ stop(): void; readonly running: boolean; readonly ran: readonly Ran[] }

const told = results as unknown as Results, count = (n: number) => n.toLocaleString('en-GB'), million = (n: number) => (n / 1e6).toPrecision(2);
const keyOf = ({ body, method, brain, n, generations, floor, untilPassed, eats, sees, life }: Choice) => [body, method, brain, n, generations, untilPassed, eats, sees, life, floor?.kind, floor?.degrees].join(' ');

/** How the last champion did, while a run is on its way. */
const so = (exam?: Exam) => (exam?.ate ? `In the exam the champion takes ${num(100 * exam.ate.ahead, 0)}% of the food ahead and ${num(100 * exam.ate.behind, 0)}% of the food behind.` : exam?.past ? `In the exam the champion climbs ${num(100 * exam.past.climbs, 0)}% of its height and ducks to ${num(100 * exam.past.ducks, 0)}%.` : `In the exam the champion goes ${num(exam?.lengths ?? 0)} body lengths.`);

export function openBoard(into: HTMLElement, host: Host): OpenBoard {
  const rows = rowsOf(told), ran = new Map<string, Ran>(), made: Ran[] = []; let creature = host.creature, going: AbortController | null = null, seed = 0;
  const picker = html('fieldset', { id: 'board-creature' }, html('legend', {}, 'Show the runs of'), ...told.creatures.map(({ id, name }) => { const input = html('input', { type: 'radio', name: 'board-creature', value: id, checked: id === creature }); return html('label', {}, input, name); }));
  const bodyOf = (id: string) => house.find((b) => b.id === id)!;

  /** One run at a time. Starting another stops the one before it. */
  async function take<T>(work: (stop: AbortSignal) => Promise<T>): Promise<T | null> {
    going?.abort(); const mine = (going = new AbortController()); host.begins();
    try { return await work(mine.signal); } catch (e) { if (mine.signal.aborted) return null; throw e; } finally { if (going === mine) { going = null; host.ends(); } }
  }
  const failed = (e: unknown) => `The run stopped: ${(e as Error).message}`;

  function show(row: Row): { section: HTMLElement; draw: () => void } {
    const charts = html('div', { class: 'charts' }), pick = html('select', { id: `pick-${row.id}` }), run = html('button', { type: 'button', class: 'btn run' }, 'Run it here'), said = html('p', { class: 'ran', role: 'status' });
    let choices: Choice[] = [];
    const chosen = () => choices[pick.selectedIndex]!;
    const paint = () => { const choice = chosen(), mine = ran.get(keyOf(choice)) ?? ran.get(keyOf({ ...choice, untilPassed: false })), is = mine ? row.mine(mine, choice) : null; charts.replaceChildren(stripChart(row.strips(creature), is?.dots ?? []), ...(row.more?.(creature) ?? []).map((strips, i) => stripChart(strips, is?.more?.[i] ?? [])), ...(row.curve ? [curveChart(row.curve(creature, choice), is?.curves ?? [])] : [])); if (run.dataset['going'] === undefined) said.textContent = is?.says ?? ''; };
    const draw = () => { const was = pick.selectedIndex; choices = row.choices(creature); pick.replaceChildren(...choices.map((c) => html('option', {}, c.name))); pick.selectedIndex = Math.min(Math.max(0, was), choices.length - 1); paint(); };
    pick.addEventListener('change', paint);
    run.addEventListener('click', () => {
      if (run.dataset['going'] !== undefined) { going?.abort(); return; }
      const choice = chosen(), body = bodyOf(choice.body), number = told.seeds[seed++ % told.seeds.length]!;
      run.dataset['going'] = ''; run.textContent = 'Stop'; said.textContent = 'Getting ready.';
      void take(async (stop) => {
        const most = Math.max(...(await host.carried(body))); stop.throwIfAborted();
        if (choice.n > most) { said.textContent = `${count(choice.n)} creatures are too many for this device. It can take ${count(most)}.`; return true; }
        const one = await tryRun({ open: host.open, judge: host.examiner({ body, kind: choice.brain, eats: choice.eats, sees: choice.sees }), body, choice, seed: number, stop, each: ({ done, of, curve }) => { said.textContent = `Seed ${count(number)}, generation ${done} of ${choice.untilPassed ? 'at most ' : ''}${of}. ${so(curve.findLast((g) => g.exam)?.exam)}`; } });
        // The same run answers every row that asks for it, but one that stopped early cannot answer for a whole one.
        ran.set(keyOf(choice), one); made.push(one); return true;
      }).then((ended) => { if (!ended) said.textContent = 'Stopped.'; return ended; }, (e) => { said.textContent = failed(e); return false; }).then((ended) => { const words = said.textContent!; delete run.dataset['going']; run.textContent = 'Run it here'; if (ended) { for (const { draw: again } of shown) again(); if (!said.textContent) said.textContent = words; } });
    });
    const section = html('section', { id: `row-${row.id}`, 'aria-labelledby': `title-${row.id}` }, html('h3', { id: `title-${row.id}` }, row.question), html('p', {}, row.says), charts, ...(host.live ? [html('div', { class: 'row' }, html('label', { for: `pick-${row.id}` }, 'On this device:'), pick, run), said] : []), html('p', { class: 'soft' }, row.note));
    return { section, draw };
  }

  /** The first row is measured here and now, so it has no recorded runs. */
  function speed(): { section: HTMLElement; draw: () => void } {
    const says = html('p'), said = html('p', { class: 'ran', role: 'status' }), run = html('button', { type: 'button', class: 'btn run' }, 'Measure it here');
    const draw = () => { const of = told.twin[creature], { name } = bodyOf(creature); says.textContent = `The Board's own runs were made on a processor. ${of ? `It works out ${million(of)} million creature-steps a second for the ${name.toLowerCase()} on one core of GitHub's machines.` : ''}`; said.textContent = ''; };
    run.addEventListener('click', () => { run.disabled = true; said.textContent = 'Measuring, for a second or two.'; const body = bodyOf(creature);
      void take(() => host.speeds(body)).then((s) => { if (s) said.textContent = s.gpu ? `This device's GPU works out ${million(s.gpu)} million creature-steps a second for the ${body.name.toLowerCase()}, and one core of its processor ${million(s.twin)} million. The GPU does ${num(s.gpu / s.twin, s.gpu > 10 * s.twin ? 0 : 1)} times as many.` : `One core of this device's processor works out ${million(s.twin)} million creature-steps a second for the ${body.name.toLowerCase()}. There is no GPU to compare it with.`; }, (e) => { said.textContent = failed(e); }).finally(() => { run.disabled = false; }); });
    return { section: html('section', { id: 'row-speed', 'aria-labelledby': 'title-speed' }, html('h3', { id: 'title-speed' }, 'How fast is this device?'), says, ...(host.live ? [html('div', { class: 'row' }, run), said] : []), html('p', { class: 'soft' }, 'A creature-step is one creature moved on by one small step of time.')), draw };
  }

  const shown = [speed(), ...rows.map(show)], day = new Date(`${told.recorded}T12:00`).toLocaleDateString('en-GB', { dateStyle: 'long' });
  picker.addEventListener('change', (e) => { creature = (e.target as HTMLInputElement).value; for (const { draw } of shown) draw(); });
  into.replaceChildren(
    html('p', {}, `${count(told.runs)} runs, recorded on ${day}. They took ${num(told.hours)} hours of one processor core${told.onGithub === told.runs ? ', on GitHub\'s machines' : ''}. Each line stands for ${told.seeds.length} runs that differ only in their seed, which is the number their luck comes from. Every creature lives like an animal here, at its own weight. The words take all ${told.creatures.length} of them together, and the charts show the one you pick.`),
    html('p', { class: 'soft' }, 'A dot is one run. The upright mark is the mean of the middle half of the runs, and the bar through it is the 95% interval of that mean. A run that never got there is counted as a failure and is never left out.'),
    picker, ...shown.map((s) => s.section),
    html('section', { id: 'exploits', 'aria-labelledby': 'title-exploits' }, html('h3', { id: 'title-exploits' }, 'How did it cheat?'), html('p', {}, 'Learning finds the faults of a world before its makers do. Each of these creatures scored well by breaking something, and was kept from before the fault was mended. The last one broke nothing. It was paid for the wrong thing.'), gallery(host.ink, host.still, host.resting)));
  for (const { draw } of shown) draw();
  return { stop: () => going?.abort(), get running() { return going !== null; }, ran: made };
}
