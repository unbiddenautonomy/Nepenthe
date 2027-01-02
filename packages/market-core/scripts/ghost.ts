/**
 * Makes the record of a world: each day as it ran with no visitor in it. Usage:
 *
 *   node scripts/ghost.ts trade --from=2026-11-02 --to=2027-12-31 --work=folder   trades the days one after another, and goes on where it stopped
 *   node scripts/ghost.ts write --work=folder --into=folder                       writes the files that the desk reads
 *   node scripts/ghost.ts check [days] --into=folder                              trades some days again, and holds them against the files
 *
 * A day opens from where the one before it really closed, so a year cannot be traded in parts. Checking can, because every close is in the record.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { join, MINUTE, MinuteBars, type Bar } from '../src/bars.ts';
import { tradingDay, type Day } from '../src/calendar.ts';
import { makeDay } from '../src/day.ts';
import { breadthOf, DAY_TICKS, doneIn, FIRST_INDEX, gaugeBar, GhostRecord, HALVES, IndexDay, INDEX_TICK, levelOf, middle, nameOf, packDays, packMinutes, RULESET, SESSIONS, unpackMinutes, type Evening, type Mark, type Market, type Minutes, type Paise, type Usual, VIX_AT } from '../src/index.ts';
import { CALM } from '../src/indices.ts';
import { COMPANIES, HOURS, INDICES } from '../src/rulebook.ts';
import { closeOf, gaugeAt } from '../src/world/history.ts';
import { worldOf } from '../src/world/world.ts';
import { daysAsked, onEveryCore, report } from './workers.ts';

const [what] = process.argv.slice(2), said = (name: string, usual = ''): string => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? usual;
const seed = said('seed', 'open 36'), into = said('into', new URL('../../dtx/public/ghost', import.meta.url).pathname), work = said('work');
/** A day as it waits to be written: its minutes packed, for every company and index, and what each book looked like in each half hour. */
interface Waiting { ruleset: number; seed: string; date: Day; before: readonly Paise[]; hash: string; ticks: readonly Paise[]; evening: Evening; minutes: string[]; books: Usual[][] }

/** Books are looked at this often, and this many of their best prices on each side count. */
const LOOKS = 5 * MINUTE, BEST = 5, HALF = 30;
/** One day of the whole market with no visitor, from the closes before it. */
function traded(date: Day, closes: readonly Paise[]): { market: Market; bars: Bar[][]; books: Usual[][] } {
  const market = makeDay({ ruleset: RULESET, seed, date, wire: 'normal', closes }, { checkpoints: false }), { view } = market, seen = COMPANIES.map(() => Array.from({ length: HALVES }, () => ({ spread: 0, depth: 0, times: 0 })));
  for (let t = HOURS.opens + LOOKS / 2; t < HOURS.closes; t += LOOKS) {
    market.step(t - view.tick);
    COMPANIES.forEach(({ id }, c) => {
      const { bid, ask } = view.quote(id), to = seen[c]![Math.floor((t - HOURS.opens) / MINUTE / HALF)]!;
      if (!bid || !ask) return;
      to.spread += ask - bid; to.times++;
      for (const side of ['bids', 'asks'] as const) for (const l of view.depth(id, side, BEST)) to.depth += l.qty;
    });
  }
  market.step(DAY_TICKS);
  const indices = new IndexDay(date, view.instruments.map((i) => i.previousClose), CALM);
  indices.run(DAY_TICKS, (c, since) => view.trades(COMPANIES[c]!.id, since));
  return {
    market, books: seen.map((all) => all.map(({ spread, depth, times }) => ({ spread: spread / times, depth: depth / times }))),
    bars: [...COMPANIES.map(({ id }) => { const day = new MinuteBars(date); for (const t of view.trades(id, 0)) day.add(t.tick, t.px, t.qty); return day.bars; }), ...INDICES.map((_, i) => [...indices.bars(i)])],
  };
}
/** Files go out as text, because every web server sends that on as it is and makes it small again on the way. */
const DAYS = 'days.json', texted = (bytes: Uint8Array): string => JSON.stringify(Buffer.from(bytes).toString('base64')), bytesOf = (file: string): Uint8Array => Buffer.from(JSON.parse(readFileSync(file, 'utf8')) as string, 'base64');
const waiting = (date: Day): string => path(work, `${date}.json`), read = (date: Day): Waiting => JSON.parse(readFileSync(waiting(date), 'utf8')) as Waiting;
const closeOfDay = (packed: string): Paise => unpackMinutes(Buffer.from(packed, 'base64')).sessions[0]!.bars.at(-1)!.close;
const closesOf = ({ minutes }: Waiting): Paise[] => COMPANIES.map((_, c) => closeOfDay(minutes[c]!));

function trade(): void {
  const from = said('from'), to = said('to'), world = worldOf(seed);
  mkdirSync(work, { recursive: true });
  let closes: readonly Paise[] = COMPANIES.map((_, i) => closeOf(world, world.placeOf(from) - 1, i));
  for (let date = from; date <= to; date = tradingDay(date, 1)) {
    if (!existsSync(waiting(date))) {
      const began = performance.now(), { market, bars, books } = traded(date, closes), ticks = market.view.instruments.map((i) => i.tick);
      const day: Waiting = { ruleset: RULESET, seed, date, before: closes, hash: market.hash(), ticks, evening: market.view.evening()!, books, minutes: bars.map((b, i) => Buffer.from(packMinutes(RULESET, [{ date, tick: ticks[i] ?? INDEX_TICK, bars: b }])).toString('base64')) };
      writeFileSync(`${waiting(date)}.part`, JSON.stringify(day));
      renameSync(`${waiting(date)}.part`, waiting(date));
      console.log(`${date} ${market.hash()} ${((performance.now() - began) / 1000).toFixed(1)} s`);
    }
    const day = read(date);
    if (day.ruleset !== RULESET || day.seed !== seed || !isDeepStrictEqual(day.before, [...closes])) throw new Error(`${date} was traded under other rules, or from other closes. Delete it and the days after it.`);
    closes = closesOf(day);
  }
}

function write(): void {
  const days = readdirSync(work).filter((f) => f.endsWith('.json')).sort().map((f) => read(f.slice(0, -'.json'.length)));
  const minutes = days.map((d) => d.minutes.map((m): Minutes => unpackMinutes(Buffer.from(m, 'base64')).sessions[0]!));
  for (const [i, d] of days.entries()) if (i && (tradingDay(d.date, -1) !== days[i - 1]!.date || !isDeepStrictEqual(d.before, closesOf(days[i - 1]!)))) throw new Error(`${d.date} does not follow from the day before it`);
  mkdirSync(path(into, 'minutes'), { recursive: true });
  // The gauge follows from the minutes of the first index, and from where it stood the evening before.
  const first = days[0]!, world = worldOf(seed), levels = INDICES.map((x) => levelOf(x, (c) => first.before[c]!)), calm = gaugeAt(world, world.placeOf(first.date) - 1);
  let index = levels[0]!, vix = calm;
  const gauges = minutes.map((m) => { const bar = join(m[FIRST_INDEX]!.bars.map((b) => gaugeBar(vix, index, b))); index = m[FIRST_INDEX]!.bars.at(-1)!.close; vix = bar.close; return bar; });
  const usual = COMPANIES.map((_, c) => Array.from({ length: HALVES }, (_, h): Usual => ({ spread: middle(days.map((d) => d.books[c]![h]!.spread)), depth: middle(days.map((d) => d.books[c]![h]!.depth)) })));
  /** The whole market at the end of each half hour of a day. */
  const marksOf = (d: Waiting, i: number): Mark[] => {
    const read = breadthOf(d.before, minutes[i]!.slice(0, FIRST_INDEX).map((m) => m.bars)), against = (h: number, of: 'spread' | 'depth') => middle(COMPANIES.map((_, c) => d.books[c]![h]![of] / usual[c]![h]![of]));
    return Array.from({ length: HALVES }, (_, h): Mark => { const { up, above, apart, together } = read[Math.min(read.length, (h + 1) * HALF) - 1]!; return { up, above, apart, together: together ?? 0, spread: against(h, 'spread'), depth: against(h, 'depth') }; });
  };
  const done = COMPANIES.map((_, c) => doneIn(minutes.map((m) => m[c]!.bars)));
  const all = packDays(seed, RULESET, [...first.before, ...levels, calm], usual, done, days.map((d, i) => ({ date: d.date, hash: d.hash, ticks: d.ticks, evening: d.evening, bars: [...minutes[i]!.map((m) => join(m.bars)), gauges[i]!], marks: marksOf(d, i) })));
  writeFileSync(path(into, DAYS), texted(all));
  let size = 0;
  for (let from = 0; from < days.length; from += SESSIONS) minutes[0]!.forEach((_, c) => { const bytes = packMinutes(RULESET, minutes.slice(from, from + SESSIONS).map((m) => m[c]!)); size += bytes.length; writeFileSync(path(into, `${nameOf(c, from / SESSIONS)}.json`), texted(bytes)); });
  console.log(`${days.length} days, from ${days[0]!.date} to ${days.at(-1)!.date}. The days take ${(all.length / 1024).toFixed(0)} KB, and their minutes ${(size / 1024 / 1024).toFixed(1)} MB.`);
}

async function check(): Promise<void> {
  const record = new GhostRecord(bytesOf(path(into, DAYS))), { dates } = record, days = Math.min(daysAsked(4), dates.length);
  const found = await onEveryCore(import.meta.url, days, (i) => {
    const at = Math.floor((i + 0.5) / days * dates.length), date = dates[at]!, { market, bars } = traded(date, record.closes(date)!), name = (c: number) => nameOf(c, Math.floor(at / SESSIONS)), file = (c: number) => path(into, `${name(c)}.json`), kept = bars.every((_, c) => existsSync(file(c)));
    return {
      date, hash: market.hash() === record.hash(date), days: bars.every((b, c) => isDeepStrictEqual(join(b), record.day(date, c))), evening: isDeepStrictEqual(rounded(market.view.evening()!), record.evening(date)),
      minutes: kept && bars.every((b, c) => { record.add(name(c), bytesOf(file(c))); return isDeepStrictEqual(b, record.minutes(date, c)); }) && isDeepStrictEqual(join(record.minutes(date, VIX_AT)!), record.day(date, VIX_AT)), kept,
    };
  });
  const { want, done } = report(), all = found.map((f) => f.date).join(', ');
  want('the record is of this ruleset', record.ruleset === RULESET, `${record.ruleset}, and the market runs ${RULESET}`);
  want('a day traded again gives the same tape', found.every((f) => f.hash), all);
  want('and the same bars', found.every((f) => f.days), `${dates.length} days, from ${dates[0]!} to ${dates.at(-1)!}`);
  want('and the same evening papers', found.every((f) => f.evening), 'money of institutions, blocks and shares taken home');
  if (found.every((f) => f.kept)) want('and the same minutes, in every company and index', found.every((f) => f.minutes), `${COMPANIES.length} companies, ${INDICES.length} indices and the gauge`);
  else console.log('       The files of minutes are not here, so they were not looked at.');
  done();
}
/** As the record writes them down. */
const rounded = (e: Evening): Evening => ({ ...e, delivered: e.delivered.map((d) => ({ ...d, share: Math.round(d.share * 10_000) / 10_000 })) });

if (!isMainThread || what === 'check') await check(); else if (what === 'trade') trade(); else if (what === 'write') write(); else throw new Error('Ask for trade, write or check');
