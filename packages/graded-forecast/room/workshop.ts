/** The workshop: a visitor ticks what a model may look at, it trains in the browser, and its score moves. Practice months are for choosing, and later months are the exam. */
import { dayOf } from '../core/days.ts';
import { FEATURES, type Feature } from '../core/features.ts';
import type { Files } from '../core/files.ts';
import type { Learner } from '../core/learn.ts';
import { WEATHER, type Place, type Weather } from '../core/pack.ts';
import { against, averageOf, type Choice, type Graded, type Kit, type Marks } from '../core/trial.ts';
import { choice, html, say, svg } from './make.ts';
import { FEATURE, MODEL, TERM } from './names.ts';
import type { Answer, Ask } from './train.ts';
import { monthOf, num, signed } from './words.ts';

type Rows = readonly (readonly [Feature, says: string])[];
/** What a model starts from: numbers that come straight from the weather models or the calendar. */
const BASE: Rows = [
  ['average', 'The mean of the weather models you ticked'], ['apart', 'How far each one is from that mean'], ['rain', 'From ECMWF’s two models'], ['chance', 'From ECMWF’s 50 other runs'],
  ['place', 'So that each city can lean its own way'], ['position', 'Latitude, longitude and height above the sea'], ['season', 'Where the day stands in the year'], ['evening', '5:30 AM or 5:30 PM'],
];
/** What is worked out from them, and from how the forecasts did before. */
const ENGINEERED: readonly (readonly [string, Rows])[] = [
  ['From what the models missed lately. In each strip of 30 days, the bolder ones count more', [
    ['lag_1', 'How far off they were the last time'], ['lag_2', 'And the time before'], ['lag_3', 'And the time before that'],
    ['week', 'Averaged over the last week'], ['month', 'Averaged over the last month'], ['fading', 'A miss counts half as much every 4 days'],
    ['momentum', 'The week’s average less the month’s'], ['swing', 'How much they jumped about in 14 days'],
  ]],
  ['From looking in cleverer places', [
    ['alike', 'The 10 past days whose forecast looked most like this one'], ['neighbours', 'The three nearest cities'], ['other_hour', 'This morning’s miss for this evening, and the other way round'], ['last_year', 'The weeks around this date, a year ago'],
  ]],
  ['From the forecasts themselves', [
    ['spread', 'Do they agree, or is the day hard to call?'], ['jump', 'The forecast less the last reading'], ['trend', 'How far the readings moved in three days'], ['revision', 'Have the models changed their mind?'], ['range', 'The evening’s forecast less the morning’s'],
  ]],
];
const TRAPS: Rows = [['weekday', 'The air does not know that it is Monday'], ['dice', 'Pure chance. It should never help']];
/** How much each of the last 30 days counts, the newest last, for the features that look back. */
const LOOKS: Partial<Record<Feature, (ago: number) => number>> = { lag_1: (a) => Number(a === 0), lag_2: (a) => Number(a === 1), lag_3: (a) => Number(a === 2), week: (a) => Number(a < 7), month: () => 1, fading: (a) => 0.5 ** (a / 4), momentum: (a) => (a < 7 ? 1 : 0.35), swing: (a) => Number(a < 14) };
const called = (m: Weather): string => { const [name, whose] = MODEL[m]; return `${whose} ${name}`; };
const LEARNERS: readonly (readonly [Learner, string])[] = [['line', 'Straight line'], ['trees', 'Boosted trees'], ['net', 'Neural network']], LEARNS: Record<Learner, string> = { line: 'Adds the clues up, each with a weight. Simple and steady.', trees: 'Hundreds of small trees of yes-or-no questions. Usually the best here.', net: 'Bends smoothly around the clues. Slower to train.' };
const USELESS: readonly Feature[] = ['weekday', 'dice'], ALL = (Object.keys(FEATURES) as Feature[]).filter((f) => !USELESS.includes(f)), MADE = ENGINEERED.flatMap(([, rows]) => rows.map(([f]) => f));
const PRESETS: readonly (readonly [string, readonly Feature[]])[] = [['Both kinds', ALL], ['Base only', BASE.map(([f]) => f)], ['Engineered only', MADE], ['None', []]];
const degrees = (x: number) => `${num(x, 3)}°`, key = (c: Choice) => [c.learner, c.models.join(), c.features.join()].join('|');

interface Try { choice: Choice; marks: Marks }

/** One question at a time goes to the second thread. A new one drops the one before. */
class Trainer {
  readonly #worker = new Worker(new URL('./train.ts', import.meta.url), { type: 'module' }); readonly #kept = new Map<string, Marks>(); #id = 0; #waits: { id: number; done: (share: number) => void; good: (m: Marks) => void; bad: (e: Error) => void } | null = null;
  readonly raw: Promise<Record<string, Graded>>;
  constructor(about: Kit, bytes: ArrayBuffer, sites: readonly Place[]) {
    const send = (a: Ask, give: Transferable[] = []) => { this.#worker.postMessage(a, give); };
    this.raw = new Promise((good, bad) => {
      this.#worker.addEventListener('error', (e) => { bad(new Error(e.message)); this.#waits?.bad(new Error(e.message)); });
      this.#worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
        if ('raw' in data) { good(data.raw); return; }
        const w = this.#waits;
        if (!w || w.id !== data.id) return;
        if ('done' in data) w.done(data.done); else { this.#waits = null; if ('marks' in data) w.good(data.marks); else w.bad(new Error(data.failed)); }
      });
    });
    send({ open: { about, bytes, sites: sites as never } }, [bytes]);
    send({ raw: true });
    this.#send = send;
  }
  readonly #send: (a: Ask) => void;
  async train(c: Choice, done: (share: number) => void): Promise<Marks> {
    const of = key(c), had = this.#kept.get(of);
    if (had) return had;
    const marks = await new Promise<Marks>((good, bad) => { this.#waits = { id: ++this.#id, done, good, bad }; this.#send({ id: this.#id, choice: c }); });
    this.#kept.set(of, marks);
    return marks;
  }
}

export async function open(into: HTMLElement, o: { files: Files; places: readonly Place[] }): Promise<void> {
  const [about, bytes] = await Promise.all([o.files.json<Kit>('workshop.json'), o.files.bytes('workshop.bin')]), trainer = new Trainer(about, bytes, o.places), raw = await trainer.raw;
  let learner: Learner = 'trees', turn = 0, exam = false, best = 0;
  const models = new Set<Weather>(WEATHER), features = new Set<Feature>(ALL), tries: Try[] = [], worth = new Map<Feature, { by: number; sure: boolean } | 'busy'>();
  let now: Try | null = null;

  // --- What can be ticked ---------------------------------------------------------------------------------------------------
  const boxes = new Map<string, HTMLInputElement>(), bars = new Map<Feature, { bar: HTMLElement; value: HTMLElement }>(), counts: (() => void)[] = [];
  const box = (id: string, on: boolean, flip: (on: boolean) => void) => { const b = html('input', { type: 'checkbox', checked: on, 'data-of': id }); b.addEventListener('change', () => { flip(b.checked); changed(); }); boxes.set(id, b); return b; };
  const flip = <T>(set: Set<T>, x: T) => (on: boolean) => { if (on) set.add(x); else set.delete(x); };
  const learners = html('div', { class: 'choice', role: 'group', 'aria-label': 'How it learns' }), learns = html('p', { class: 'soft' }), chips = html('div', { class: 'chips' }, ...WEATHER.map((m) => html('label', { class: MODEL[m][2] === 'AI' ? 'ai' : 'physics' }, box(m, true, (on) => { if (!on && models.size === 1) { boxes.get(m)!.checked = true; return; } flip(models, m)(on); }), html('span', {}, called(m)))));
  /** Thirty days in small, darker where the feature looks. */
  const looks = (id: Feature) => { const of = LOOKS[id]; return of ? [svg('svg', { class: 'looks', viewBox: '0 0 89 16', 'aria-hidden': 'true' }, ...Array.from({ length: 30 }, (_, i) => svg('rect', { x: i * 3, y: 0, width: 2, height: 16, rx: 1, 'fill-opacity': (0.14 + 0.86 * of(29 - i)).toFixed(2) })))] : []; };
  const tiles = (rows: Rows) => html('div', { class: 'tiles' }, ...rows.map(([id, says]) => {
    const bar = html('i'), value = html('em');
    bars.set(id, { bar, value });
    return html('label', {}, box(id, features.has(id), flip(features, id)), html('span', {}, html('b', {}, FEATURE[id]), ...(TERM[id] ? [html('code', {}, TERM[id])] : []), html('small', {}, says), ...looks(id), html('span', { class: 'worth' }, bar, value)));
  }));
  /** A group with its own count, and one press for all of it or none. */
  const group = (title: string, says: string, own: readonly Feature[], ...inside: HTMLElement[]) => {
    const count = html('span', { class: 'soft' }), all = html('button', { type: 'button', class: 'text' });
    all.addEventListener('click', () => { const on = own.every((f) => features.has(f)); restore({ ...chosen(), features: on ? [...features].filter((f) => !own.includes(f)) : [...features, ...own.filter((f) => !features.has(f))] }); });
    counts.push(() => { const n = own.filter((f) => features.has(f)).length; say(count, `${n} of ${own.length} on`); say(all, n === own.length ? 'Turn all off' : 'Turn all on'); });
    return html('fieldset', {}, html('legend', {}, title), html('div', { class: 'row' }, html('p', { class: 'soft' }, says), count, all), ...inside);
  };
  const presets = html('div', { class: 'choice', id: 'presets', role: 'group', 'aria-label': 'Quick picks' }, ...PRESETS.map(([name, set]) => { const b = html('button', { type: 'button' }, name); b.addEventListener('click', () => { restore({ learner, models: [...models], features: set }); }); counts.push(() => { b.setAttribute('aria-pressed', String(set.length === features.size && set.every((f) => features.has(f)))); }); return b; }));
  const count = () => { counts.forEach((c) => { c(); }); say(learns, LEARNS[learner]); };
  const show = choice<Learner>(learners, LEARNERS, learner, (l) => { learner = l; changed(); });
  const chosen = (): Choice => ({ learner, models: WEATHER.filter((m) => models.has(m)), features: (Object.keys(FEATURES) as Feature[]).filter((f) => features.has(f)) });
  const restore = (c: Choice) => { learner = c.learner; show(learner); models.clear(); c.models.forEach((m) => models.add(m)); features.clear(); c.features.forEach((f) => features.add(f)); for (const [id, b] of boxes) b.checked = models.has(id as Weather) || features.has(id as Feature); changed(); };

  // --- How it did -------------------------------------------------------------------------------------------------------------
  const score = html('output', { class: 'total' }, '–'), busy = html('i', { class: 'busy' }), verdict = html('p', { role: 'status' }), race = html('div', { class: 'race' }), chart = svg('svg', { role: 'group', 'aria-label': 'Your tries' }), unit = html('span', { class: 'soft' }), tried = html('p', { class: 'soft' });
  const sit = html('button', { type: 'button', class: 'btn fill' }, 'Take the final exam'), result = html('p', { role: 'status' }), alone = html('button', { type: 'button', class: 'btn' }, 'Try each one alone'), without = html('button', { type: 'button', class: 'btn' }, 'Take each one away'), asks = html('p', { class: 'soft', role: 'status' });

  /** What changed between two tries, in words. */
  const change = (a: Choice, b: Choice): string => {
    const gone = [...a.features.filter((f) => !b.features.includes(f)).map((f) => FEATURE[f]), ...a.models.filter((m) => !b.models.includes(m)).map(called)], come = [...b.features.filter((f) => !a.features.includes(f)).map((f) => FEATURE[f]), ...b.models.filter((m) => !a.models.includes(m)).map(called)];
    if (a.learner !== b.learner) return `As ${b.learner === 'line' ? 'a straight line' : b.learner === 'trees' ? 'boosted trees' : 'a neural network'}`;
    if (gone.length + come.length === 1) return gone.length ? `Without “${gone[0]!}”` : `With “${come[0]!}”`;
    return 'With these changes';
  };
  const compare = (before: Try, after: Try): string => {
    const g = against(after.marks.practice, before.marks.practice), words = change(before.choice, after.choice);
    if (!g || Math.abs(g.gap) < 0.0005) return `${words} nothing changes.`;
    const sure = g.low > 0 || g.high < 0;
    return `${words} it misses by ${num(Math.abs(g.gap), 3)}° ${g.gap > 0 ? 'more' : 'less'}. ${sure ? 'That is more than chance can explain' : 'Chance alone can do that'} (95% range ${signed(g.low, 3)} to ${signed(g.high, 3)}).`;
  };

  function draw(): void {
    if (!now) return;
    const part = exam ? 'exam' : 'practice', mine = averageOf(now.marks[part]), rows: [string, number, string][] = [['ECMWF’s physics model', averageOf(raw['physics']![part]), 'physics'], ['ECMWF’s AI model', averageOf(raw['ai']![part]), 'ai'], [now.choice.models.length > 1 ? `Plain average of your ${now.choice.models.length} weather models` : `${called(now.choice.models[0]!)}, as it is`, averageOf(now.marks.plain[part]), 'before'], ['Your model', mine, 'you']];
    if (tries.length > 1 && tries[best] !== now) rows.push([`Your best in practice, try ${best + 1}`, averageOf(tries[best]!.marks[part]), 'before']);
    const most = Math.max(...rows.map(([, x]) => x));
    say(score, degrees(mine)); say(unit, `off on average, a day ahead${exam ? ', in the exam' : ''}. Lower is better`);
    race.replaceChildren(...rows.map(([name, x, who]) => { const bar = html('i', { class: who }); bar.style.width = `${(x / most) * 100}%`; return html('div', {}, html('span', {}, name), html('b', {}, degrees(x)), bar); }));
    // Every try is a dot, and a press brings it back.
    const wide = chart.clientWidth || 360, tall = 150, left = 44, all = tries.flatMap((t) => [averageOf(t.marks.practice), ...(exam ? [averageOf(t.marks.exam)] : [])]), low = Math.min(...all) - 0.004, high = Math.max(...all) + 0.004, x = (n: number) => left + 12 + (n * (wide - left - 26)) / Math.max(7, tries.length - 1), y = (v: number) => 10 + ((high - v) / (high - low)) * (tall - 28);
    chart.setAttribute('viewBox', `0 0 ${wide} ${tall}`);
    chart.replaceChildren(...[low + 0.004, high - 0.004].map((v) => svg('text', { x: 0, y: y(v) + 4 }, num(v, 2))), svg('line', { class: 'day', x1: left, x2: wide, y1: tall - 8, y2: tall - 8 }), svg('path', { class: 'line before', d: `M${tries.map((t, n) => `${x(n)} ${y(averageOf(t.marks.practice))}`).join('L')}` }),
      ...tries.flatMap((t, n) => {
        const p = averageOf(t.marks.practice), e = averageOf(t.marks.exam), dot = svg('circle', { class: `try${t === now ? ' now-is' : ''}`, cx: x(n), cy: y(p), r: 7, tabindex: 0, role: 'button', 'aria-label': `Try ${n + 1}: ${degrees(p)}. Bring it back.` }), back = () => { restore(t.choice); };
        dot.addEventListener('click', back); dot.addEventListener('keydown', (k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); back(); } });
        return exam ? [svg('line', { class: 'gap', x1: x(n), x2: x(n), y1: y(p), y2: y(e) }), svg('rect', { class: 'sat', x: x(n) - 5, y: y(e) - 5, width: 10, height: 10 }), dot] : [dot];
      }));
    say(tried, `${tries.length === 1 ? 'Your first try.' : `${tries.length} tries.`} Press a dot to go back to it.${exam ? ' Squares are exam results.' : ''}`);
    if (exam) {
      const order = tries.map((t, n) => ({ n, e: averageOf(t.marks.exam) })).sort((a, b) => a.e - b.e), place = order.findIndex(({ n }) => n === best) + 1;
      say(result, `In the exam it misses by ${degrees(averageOf(now.marks.exam))}. ${tries.length < 3 ? 'The exam months were easier for every model, so set it against the others’ exam results and not against its own practice.' : place === 1 ? `Your best in practice, try ${best + 1}, is also first of ${tries.length} in the exam.` : `Your best in practice, try ${best + 1}, comes ${place === 2 ? 'second' : place === 3 ? 'third' : `${place}th`} of ${tries.length} in the exam. The more you try, the more the best one owes to luck.`}`);
    }
    const largest = Math.max(0.01, ...[...worth.values()].map((w) => (w === 'busy' ? 0 : w.by)));
    for (const [f, { bar, value }] of bars) {
      const w = worth.get(f);
      say(value, w === undefined ? '' : w === 'busy' ? '…' : num(w.by, 3));
      bar.className = w && w !== 'busy' && w.sure ? 'sure' : '';
      bar.style.width = w && w !== 'busy' ? `${(Math.max(0, w.by) / largest) * 100}%` : '0';
    }
  }

  // --- Training ------------------------------------------------------------------------------------------------------------------
  const progress = (share: number) => { busy.style.width = `${share * 100}%`; };
  function changed(): void { worth.clear(); count(); say(asks, ''); void train(); }
  async function train(): Promise<void> {
    const mine = ++turn, c = chosen(), before = now;
    alone.disabled = without.disabled = sit.disabled = true;
    progress(0.03);
    // A few quick ticks make one try.
    await new Promise((r) => { setTimeout(r, before ? 180 : 0); });
    if (mine !== turn) return;
    try {
      const marks = await trainer.train(c, (share) => { if (mine === turn) progress(share); });
      if (mine !== turn) return;
      const had = tries.findIndex((t) => key(t.choice) === key(c));
      now = tries[had] ?? { choice: c, marks };
      if (had < 0) tries.push(now);
      best = tries.reduce((b, t, n) => (averageOf(t.marks.practice) < averageOf(tries[b]!.marks.practice) ? n : b), 0);
      say(verdict, before && before !== now ? compare(before, now) : `${c.features.length ? `It learned from ${marks.learned.toLocaleString('en-GB')} forecasts in ${num(marks.took / 1000, 1)} seconds, on your device. Now turn something off and see what happens.` : 'With nothing ticked it learns one number: by how much the plain average is off as a whole.'}`);
      draw();
    } catch (error) { console.warn(error); say(verdict, 'This browser could not train it. Reload the page to try again.'); }
    if (mine === turn) { progress(0); sit.disabled = false; alone.disabled = without.disabled = features.size === 0; }
  }
  sit.addEventListener('click', () => { exam = true; sit.hidden = true; draw(); });
  /** Trains once for each ticked feature: with nothing else, or with everything else. */
  async function weigh(single: boolean): Promise<void> {
    const mine = ++turn, whole = now!, list = whole.choice.features;
    alone.disabled = without.disabled = true; worth.clear();
    // Alone, a feature has to beat a model that is told nothing.
    const bar = single ? await trainer.train({ ...whole.choice, features: [] }, () => {}) : whole.marks;
    for (const [n, f] of list.entries()) {
      worth.set(f, 'busy'); draw();
      say(asks, `Training it again ${single ? 'with' : 'without'} each one: ${n + 1} of ${list.length}.`);
      const marks = await trainer.train({ ...whole.choice, features: single ? [f] : list.filter((g) => g !== f) }, () => {});
      if (mine !== turn) return;
      const g = single ? against(bar.practice, marks.practice) : against(marks.practice, bar.practice);
      worth.set(f, { by: g?.gap ?? 0, sure: (g?.low ?? 0) > 0 }); draw();
    }
    const useful = list.filter((f) => { const w = worth.get(f); return w && w !== 'busy' && w.sure; }).length;
    say(asks, single ? `The bar on each feature is how much of a degree that one feature takes off, with no other to help. ${useful} of ${list.length} help more than chance can explain.` : `The bar on each feature is how much more it misses without that one feature. Losing one of ${useful} hurts more than chance can explain. When any of the other ${list.length - useful} is gone, the rest fill in for it.`);
    alone.disabled = without.disabled = false;
  }
  alone.addEventListener('click', () => { void weigh(true); });
  without.addEventListener('click', () => { void weigh(false); });

  const step = (n: number, title: string) => html('h3', {}, html('span', { class: 'step' }, String(n)), title);
  into.replaceChildren(
    html('div', { class: 'two build' },
      html('div', { id: 'choices' },
        step(1, 'Pick how it learns'), html('div', { class: 'row' }, learners), learns,
        step(2, 'Pick the weather models it hears'), chips, html('p', { class: 'soft' }, 'Orange ones solve the equations of the air. Blue ones are AI.'),
        step(3, 'Pick its clues, called features'), presets,
        group('Base features', 'Straight from the weather models and the calendar.', BASE.map(([f]) => f), tiles(BASE)),
        group('Engineered features', 'Worked out from past misses and past forecasts. A miss is what the thermometer read, less what the models said.', MADE, ...ENGINEERED.flatMap(([title, rows]) => [html('h4', {}, title), tiles(rows)])),
        group('Traps', 'Two features that are of no use. See if your model falls for them.', USELESS, tiles(TRAPS))),
      html('div', { id: 'scored', class: 'scored' },
        html('h3', {}, 'Your model'), html('div', { class: 'score-of' }, html('div', { class: 'counted' }, score, unit), html('div', { class: 'busy-of' }, busy), verdict), race,
        html('h4', {}, 'Your tries'), chart, tried,
        html('details', {}, html('summary', {}, 'Which feature matters most?'), html('p', { class: 'soft' }, 'A feature can be strong alone and still not be missed, because another one says the same.'), html('div', { class: 'row' }, alone, without), asks),
        html('details', {}, html('summary', {}, 'Is it really better, or just lucky?'), html('p', { class: 'soft' }, `Every score so far is from the practice months, ${monthOf(dayOf(about.practice))} to ${monthOf(dayOf(about.exam) - 1)}. If you tune to the same months for long enough, you fit their luck. So the days from ${monthOf(dayOf(about.exam))} on are kept back as an exam. Take it when you have chosen.`), html('div', { class: 'row' }, sit), result))));
  count();
  await train();
}
