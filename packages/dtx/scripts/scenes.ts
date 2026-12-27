/**
 * Plays every day of every scene with a few simple traders, to see what its medals ask for. The good ones read what anybody can read and
 * are as slow as a person. Each scene must pay the right idea, and must not pay the wrong one.
 * Usage: npm run scenes -- [scene] [day, from 1] [--quick for the named companies alone]
 */
import { RULESET, tickAt, type Market } from '@nepenthe/market-core';
import { makeDay } from '../../market-core/src/day.ts';
import { SimDesk, START } from '../src/market/desk.ts';
import { dayFor, nameOf, type Said, type Scene, type Take } from '../src/market/scene.ts';
import { SCENES } from '../src/market/scenes.ts';

/** Seconds a person needs to read a line and send an order. */
const READS = 10, LAKH = 1_00_000_00;
interface Table { desk: SimDesk; scene: Scene; take: Take; tick: number; /** Brings a holding to so many rupees' worth, bought or sold. */ hold(name: string, lakhs: number): void; flat(): void; px(name: string): number; print?: Said; /** Seconds since it printed. */ since: number }
type Bot = (t: Table) => void;
const way = (l: Said) => (l.way === 'up' ? 1 : -1) * (l.kind === 'deny' ? -1 : 1), left = (t: Table) => tickAt(t.scene.to) - t.tick;

export const BOTS: Record<string, Record<string, Bot>> = {
  'trade-the-number': {
    // Goes with the number, and then with the outlook.
    'reads both': (t) => { const l = t.print; if (l && t.since === READS && l.kind !== 'neutral') t.hold(nameOf(l.on, t.take), 15 * way(l)); if (left(t) === 45) t.flat(); },
    'reads the number and holds': (t) => { const l = t.print; if (l?.kind === 'result' && t.since === READS) t.hold(nameOf(l.on, t.take), 15 * way(l)); if (left(t) === 45) t.flat(); },
    'reads it, and leaves before the call': (t) => { const l = t.print; if (l?.kind === 'result' && t.since === READS) t.hold(nameOf(l.on, t.take), 15 * way(l)); if (l?.kind === 'result' && t.since === 330) t.flat(); },
    'a minute and a half late': (t) => { const l = t.print; if (l?.kind === 'result' && t.since === 90) t.hold(nameOf(l.on, t.take), 15 * way(l)); if (left(t) === 45) t.flat(); },
    'a hundred shares, by the book': (t) => { const l = t.print; if (l && t.since === READS) t.hold(nameOf(l.on, t.take), 1.2 * way(l)); if (left(t) === 45) t.flat(); },
    'against the number': (t) => { const l = t.print; if (l?.kind === 'result' && t.since === READS) t.hold(nameOf(l.on, t.take), -15 * way(l)); if (left(t) === 45) t.flat(); },
  },
  'true-or-false': {
    // With the newswire and small talk, against big talk, and then with whatever settles it.
    'weighs the source, then trades the word': (t) => { judge(t, (l) => l.source === 'talk' && l.size > 1 ? 'fade' : 'follow', true); },
    'weighs the source': (t) => { judge(t, (l) => l.source === 'talk' && l.size > 1 ? 'fade' : 'follow', false); },
    'knows the truth, then trades the word': (t) => { judge(t, (l) => l.true ? 'follow' : 'fade', true); },
    'waits for the word': (t) => { judge(t, () => 'wait', true); },
    'believes everything': (t) => { const l = t.print; if (l?.kind === 'report' && t.since === READS) t.hold(nameOf(l.on, t.take), 15 * way(l)); if (left(t) === 45) t.flat(); },
    'believes nothing': (t) => { const l = t.print; if (l?.kind === 'report' && t.since === READS) t.hold(nameOf(l.on, t.take), -15 * way(l)); if (left(t) === 45) t.flat(); },
  },
  'the-opening-drive': {
    // Follows the name that has gone furthest one way over five minutes, once it stands out.
    'follows the strongest': (t) => { drive(t, 5 * 60 + 60, 15); },
    'follows it at once': (t) => { drive(t, 3 * 60, 15); },
    'follows it late': (t) => { drive(t, 10 * 60, 15); },
    'fades it': (t) => { drive(t, 6 * 60, -15); },
  },
};
/** Follows a story at once, or fades it when the first rush is done, and leaves on the word that settles it, or turns to go with that. */
function judge(t: Table, how: (l: Said) => 'follow' | 'fade' | 'wait', word: boolean): void {
  if (left(t) === 45) t.flat();
  const l = t.print; if (!l || left(t) <= 45) return;
  const name = nameOf(l.on, t.take), idea = how(l);
  if (l.kind === 'report') { if (idea === 'follow' && t.since === READS) t.hold(name, 15 * way(l)); if (idea === 'fade' && t.since === 150) t.hold(name, -15 * way(l)); } else if (t.since === READS) t.hold(name, word ? 15 * way(l) : 0);
}
const opened = new WeakMap<SimDesk, Map<string, number>>();
function drive(t: Table, after: number, lakhs: number): void {
  const opens = tickAt('09:15'), at = t.tick - opens;
  if (at === 60) opened.set(t.desk, new Map(t.take.names.map((n) => [n, t.px(n)])));
  if (at === after) { const from = opened.get(t.desk)!, gone = t.take.names.map((n) => ({ n, by: t.px(n) / from.get(n)! - 1 })).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0]!; t.hold(gone.n, lakhs * Math.sign(gone.by)); }
  if (left(t) === 120) t.flat();
}

/** Plays one day of a scene with one trader. */
export function play(scene: Scene, take: Take, bot: Bot, market?: Market): SimDesk {
  const desk = new SimDesk({ scene: scene.id, take: scene.takes.indexOf(take) }, START, market), { market: { view }, session } = desk, held = new Map<string, number>();
  desk.run(tickAt(scene.from));
  session.begin();
  const px = (n: string) => view.quote(n).last, to = (n: string, want: number) => { const by = want - (held.get(n) ?? 0); if (by) { held.set(n, want); desk.answer({ kind: 'place', order: { instrument: n, side: by > 0 ? 'buy' : 'sell', type: 'market', product: 'intraday', qty: Math.abs(by), validity: 'day' } }); } };
  while (session.state === 'on') {
    const { tick } = view, print = take.lines.findLast((l) => l.text && tickAt(l.at) <= tick);
    bot({ desk, scene, take, tick, px, since: print ? tick - tickAt(print.at) : 0, ...(print ? { print } : {}), hold: (n, lakhs) => { to(n, Math.round(lakhs * LAKH / px(n))); }, flat: () => { for (const n of held.keys()) to(n, 0); } });
    desk.run(1);
  }
  return desk;
}

if (import.meta.main) {
  const quick = process.argv.includes('--quick'), [only, day] = process.argv.slice(2).filter((a) => !a.startsWith('--')), rupees = (p: number) => Math.round(p / 100).toLocaleString('en-IN');
  for (const scene of SCENES) for (const [n, take] of scene.takes.entries()) {
    if ((only && scene.id !== only) || (day && Number(day) !== n + 1)) continue;
    console.log(`${scene.title}, day ${n + 1}, on ${take.names.join(', ')}. Medals at ${take.medals.map((m) => m.toLocaleString('en-IN')).join(', ')}`);
    for (const [name, bot] of Object.entries(BOTS[scene.id] ?? {})) {
      const { session } = play(scene, take, bot, quick ? makeDay({ ruleset: RULESET, ...dayFor(take) }, { companies: take.names, checkpoints: false }) : undefined), { score, deepest, medal, ended } = session.standing();
      console.log(`  ${name.padEnd(38)} ${rupees(score).padStart(9)}  at worst ${rupees(deepest).padStart(8)}  ${['no medal', 'bronze', 'silver', 'gold'][medal]}${ended === 'loss' ? ', stopped by its loss' : ''}`);
    }
  }
}
