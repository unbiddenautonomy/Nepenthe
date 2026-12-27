import type { DaySettings, HeadlineKind, Staged, StorySource, System } from '../public.ts';
import { stream, type Stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import { NEWS } from './settings.ts';

/** One line the wire will print. Its number is its place in the day, and stays the same in every copy of the day. */
export interface Line {
  id: number;
  tick: Tick;
  kind: HeadlineKind;
  source: StorySource | 'mill';
  ticker: number;
  way: Way | 0;
  score: number;
  size: number;
  story?: Story;
  early?: Early;
  /** The wire never prints it. */
  quiet?: true;
}

/** A story and its hidden truth. */
export interface Story { id: number; ticker: number; way: Way; size: number; source: StorySource; true: boolean }

/** Someone who trades before a line prints: a leak ahead of a true story, or whoever planted a rumour. */
export interface Early { from: Tick; leaves: Tick; /** Picks one of the company's regular traders. */ who: number; times?: number }
/** Lines a scene stages are numbered from here, and so are their stories. */
export const STAGED = 500;

const SOURCES: StorySource[] = ['notices', 'wire', 'talk'];

function pick<T extends { share: number }>(draws: Stream, options: readonly T[]): number {
  let u = draws.next();
  for (let i = 0; i < options.length - 1; i++) { u -= options[i]!.share; if (u < 0) return i; }
  return options.length - 1;
}
const between = (draws: Stream, [low, high]: readonly number[]): number => low! + draws.below(high! - low! + 1);

/** Puts a scene's lines on the day's wire. What the day itself had to say of those companies is left unsaid, and so is any story of its own that would print close to them. */
export function stage(lines: readonly Line[], script: readonly Staged[], indexOf: (ticker: string) => number): Line[] {
  const staged = script.map((s, i): Line => {
    const ticker = indexOf(s.ticker), way = s.kind === 'neutral' ? 0 : s.kind === 'deny' ? -s.way as Way : s.way, story = STAGED + s.story;
    return {
      id: STAGED + i, tick: s.tick, kind: s.kind, source: s.source, ticker, way, score: 100 * way, size: way ? s.size : 0,
      ...(way ? { story: { id: story, ticker, way: s.way, size: s.size, source: s.source, true: s.true } } : {}), ...(s.early ? { early: { ...s.early, who: i } } : {}), ...(s.quiet ? { quiet: true } : {}),
    };
  });
  const clear = (l: Line) => staged.every((s) => s.ticker !== l.ticker && Math.abs(s.tick - l.tick) >= NEWS.wire.gap), lost = new Set(lines.flatMap((l) => (!clear(l) && l.story ? [l.story.id] : [])));
  return [...lines.filter((l) => clear(l) && !(l.story && lost.has(l.story.id))), ...staged].sort((a, b) => a.tick - b.tick || a.id - b.id);
}

/** Everything the wire will print today about so many companies, settled before the day opens. `seed` is the day's own. */
export function schedule(day: Pick<DaySettings, 'wire' | 'off'>, seed: string, companies: number): Line[] {
  const off = (s: System) => day.off?.includes(s) ?? false, w = NEWS.wire, density = w.density[day.wire];
  const draws = stream(seed, 'stories'), timing = stream(seed, 'wire times'), leaks = stream(seed, 'leaks'), mill = stream(seed, 'mill');
  const free = new Set(Array.from({ length: w.slots }, (_, i) => i));
  const lines: (Omit<Line, 'id' | 'tick'> & { slot: number; leak?: { early: number; who: number; leaves: Tick } })[] = [];
  const take = (slots: number[]): number => { const slot = slots[timing.below(slots.length)]!; free.delete(slot); return slot; };

  // The two results stand apart in the middle of the day, and no story may take their place.
  for (let i = 0; i < w.results; i++) take([...free].filter((s) => (i === 0 ? s >= 9 && s <= 14 : s >= 20 && s <= 26)));

  const reliability = Object.fromEntries(SOURCES.map((s) => { const r = NEWS.sources[s]; return [s, draws.next() < r.goodDays ? r.good : r.bad]; })) as Record<StorySource, number>;
  const stories = between(draws, density.stories);
  const growing: { from: number; to: number; line(slot: number): (typeof lines)[number] }[] = [];
  let notices = 0;
  for (let id = 1; id <= stories; id++) {
    let source = SOURCES[pick(draws, SOURCES.map((s) => NEWS.sources[s]))]!;
    const instead = draws.next() < 0.56 ? 'wire' : 'talk', at = pick(draws, NEWS.sizes), ticker = draws.below(companies), way = draws.next() < 0.5 ? 1 : -1;
    const luck = draws.next(), develops = draws.next() < w.development;
    if (source === 'notices' && ++notices > w.noticesLimit) source = instead;
    const { size } = NEWS.sizes[at]!, story: Story = { id, ticker, way, size, source, true: luck < reliability[source] + NEWS.sources[source].bySize[at]! };
    const leaked = leaks.next() < NEWS.leaks.share, early = between(leaks, NEWS.leaks.early), who = leaks.below(1000);
    const line = (kind: HeadlineKind, slot: number, sign: 1 | -1 = 1) => ({ kind, slot, source, ticker, way: way * sign as Way, score: 100 * way * sign, size, story });

    const open = [...free], reports = id === 1 ? [0] : open;
    if (source === 'notices') {
      lines.push({ ...line('report', take(reports)), ...(leaked && !off('leaks') ? { leak: { early, who, leaves: NEWS.leaks.leaves } } : {}) });
      continue;
    }
    // A report needs a free slot 40 to 85 minutes later to be settled in.
    const [soon, late] = w.settles as [number, number], settling = (r: number) => open.filter((s) => s >= r + soon && s <= r + late);
    const possible = reports.filter((r) => settling(r).length);
    if (!possible.length) continue;
    const from = take(possible), to = take(settling(from));
    lines.push({ ...line('report', from), ...(leaked && story.true && !off('leaks') ? { leak: { early, who, leaves: NEWS.leaks.leaves } } : {}) });
    lines.push(story.true ? line('confirm', to) : line('deny', to, -1));
    if (develops) growing.push({ from, to, line: (slot) => line('development', slot) });
  }

  const rumours = density.mill + (mill.next() < w.extraMill ? 1 : 0);
  for (let i = 0; i < rumours; i++) {
    const ticker = mill.below(companies), way = mill.next() < 0.5 ? 1 : -1, score = way * (50 + mill.below(51)), planted = mill.next() < NEWS.mill.planted;
    const early = between(mill, NEWS.leaks.early), who = mill.below(1000);
    lines.push({ kind: 'rumour', slot: take([...free]), source: 'mill', ticker, way, score, size: NEWS.mill.size, ...(planted ? { leak: { early, who, leaves: 180 } } : {}) });
  }
  for (let i = 0; i < density.neutral; i++)
    lines.push({ kind: 'neutral', slot: take([...free]), source: SOURCES[draws.below(3)]!, ticker: draws.below(companies), way: 0, score: 0, size: 0 });

  // Developments come last, into whatever room the day has left.
  for (const { from, to, line } of growing) {
    const middle = [...free].filter((s) => s > from && s < to);
    if (middle.length && lines.length + w.results < density.most) lines.push(line(take(middle)));
  }

  // Even slots would tick like a clock, so each line then moves within the room its neighbours leave.
  lines.sort((a, b) => a.slot - b.slot);
  const base = (i: number) => (lines[i] ? w.first + lines[i]!.slot * w.slot : Infinity), room = w.slot / 2;
  let last = -Infinity;
  return lines.map(({ slot, leak, ...line }, i) => {
    const low = Math.max(w.first, last + w.gap, base(i) - room), high = Math.min(base(i + 1) - w.gap, base(i) + room), tick = between(timing, [low, Math.max(low, high)]);
    last = tick;
    return { ...line, id: i + 1, tick, ...(leak ? { early: { from: tick - leak.early, leaves: tick + leak.leaves, who: leak.who } } : {}) };
  }).filter((l) => !(l.story && off('stories')) && !(l.kind === 'rumour' && off('mill')) && !(l.kind === 'neutral' && off('neutral')));
}
