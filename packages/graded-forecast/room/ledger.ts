/** The Ledger: what the live record has cost so far, as the job itself counted it, and which runs it missed. */
import { dayOf } from '../core/days.ts';
import { facts, html } from './make.ts';
import type { Fill } from './panels.ts';
import { dayText, longDay, moment } from './words.ts';

interface Status {
  updated: string; newest: { run: string | null };
  ledger: { since: string; days: number; missing: number; late: number; runs: number; minutes: number; megabytes: number; bets: number; dollars: number } | null;
  missed: { run: string; what: 'missing' | 'late' | 'parts missing' }[]; versions: { ai: [string, number][] };
}
const count = (n: number) => n.toLocaleString('en-GB'), many = (n: number, one: string, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`, SHOWN = 30;
const WORDS = { saved: 'saved in time', late: 'late, so not live', 'parts missing': 'saved with parts missing', missing: 'missed', before: 'before the record began' } as const;

export const fill: Fill = async (into, o) => {
  const status = await o.files.json<Status>('status.json'), l = status.ledger;
  if (!l) { into.replaceChildren(html('p', {}, 'The ledger opens with the first forecast that is saved before its weather.')); return () => {}; }
  const last = dayOf(status.newest.run ?? l.since), first = dayOf(l.since), what = new Map(status.missed.map((m) => [dayOf(m.run), m.what]));
  const squares = Array.from({ length: SHOWN }, (_, i) => { const day = last - SHOWN + 1 + i, kind = day < first ? 'before' : what.get(day) ?? 'saved', b = html('i', { class: kind.split(' ')[0]! }); b.title = `${dayText(day)}: ${WORDS[kind]}`; return b; });
  const saved = squares.filter((s) => s.className === 'saved').length, ai = status.versions.ai.at(-1);
  into.replaceChildren(
    html('h3', {}, 'The last 30 mornings'), html('div', { class: 'mornings', role: 'img', 'aria-label': `${many(saved, 'forecast')} saved in time, out of the last ${Math.min(SHOWN, last - first + 1)}` }, ...squares),
    html('p', { class: 'soft' }, 'One square for each day’s forecasts. A full one was saved whole and before its weather. A half one came late or lacks a part, a crossed one was missed, and an empty one is from before the record began.'),
    facts(
      ['On its own for', `${many(l.days, 'day')}, since ${longDay(first)}`],
      ['Forecasts missed', `${l.missing}, and ${l.late} saved too late to count`],
      ['Read', l.megabytes < 1000 ? `${count(l.megabytes)} MB of forecasts and readings` : `${(l.megabytes / 1000).toFixed(1)} GB of forecasts and readings`],
      ['GitHub’s machines', `${many(l.minutes, 'minute')}, in ${many(l.runs, 'run')} of the job`],
      ['Guesses taken', count(l.bets)],
      ['Money spent', `$${l.dollars}. Every source is free and open, and so are these machines for a public project.`],
      ...(ai ? [['The AI model’s version', `${ai[1]}, first seen on ${longDay(dayOf(ai[0]))}`] as const] : [])),
    html('p', { class: 'soft' }, `Counted by the job itself, up to ${moment(Date.parse(status.updated))}.`));
  return () => {};
};
