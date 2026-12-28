/** What the backgammon bot thinks, how much it has practised, and what its younger selves would do. */
import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { PRACTICE, type Backgammon, type Ranked } from '@nepenthe/board-core';
import { outward } from '../follow.ts';
import type { Arrow, Session } from '../session.ts';
import results from '../../../../tools/train-backgammon/results.json';

const count = (n: number) => n.toLocaleString('en-US'), pct = (v: number) => `${Math.round(v * 100)}%`;
type Best = { key: string; notation: string; chance: number; arrows: Arrow[] };

function describe(s: Session, ply: number, list: Ranked[], most: number): Best[] {
  return s.lookAt(ply, (t) => { const table = t as Backgammon, plays = table.plays(); return list.slice(0, most).map((r) => ({ key: String(r.play), notation: table.notation(r.play), chance: r.chance, arrows: plays[r.play]!.hops.map((h) => ({ from: outward(table.side, h.from), to: outward(table.side, h.from - h.die) })) })); });
}

export function PracticeView(p: { s: Session; show: (a: Arrow[]) => void }) {
  const s = p.s, [all, setAll] = createSignal<Ranked[][] | null>(null), [asking, setAsking] = createSignal(false), [asked, setAsked] = createSignal(false);
  // The answers belong to one roll. They go when the turn does.
  createEffect(on(() => [s.base().ply, s.seed(), s.rolled()].join(), () => { setAll(null); p.show([]); }));
  const yourTurn = () => s.live() && !s.over() && !s.needsRoll() && !s.thinking();
  const ask = async () => { const key = s.base().ply; setAsking(true); setAsked(true); try { const a = await s.askAll(); if (s.base().ply === key) setAll(a); } catch { /* the button is still there to press again */ } setAsking(false); };
  const nudge = () => !asked() && yourTurn() && s.moves().length >= 4;
  const stages = createMemo(() => { const a = all(); return a && s.base().ply < Infinity ? a.map((list, i) => ({ games: PRACTICE[i]!, best: describe(s, s.base().ply, list, 1)[0]!, among: a.at(-1)!.findIndex((r) => r.play === list[0]!.play) + 1 })) : []; });
  const last = createMemo(() => { const m = s.considered(); return m && s.base().ply >= m.ply ? { ...m, best: describe(s, m.ply, m.list, 5) } : null; });
  const wins = results.seeds.find((x) => x.seed === results.shipped)?.wins as Record<string, number> | undefined;
  return (
    <section class="mind" aria-label="What the bot thinks">
      <Fortune s={s} />
      <div class="ask" classList={{ nudge: nudge() }}>
        <button type="button" class="strong wide" disabled={!yourTurn() || asking()} onClick={ask}>Ask all five</button>
        <p class="cap">{all() ? 'The best play here, to each of them.' : yourTurn() ? 'What would the bot play here after 100 games of practice, and after 5,000,000?' : 'Roll first. Then ask what each stage of its practice would play.'}</p>
        <Show when={stages().length}>
          <ol class="stages">
            <For each={stages()}>{(t) => (
              <li><button type="button" onClick={() => p.show(t.best.arrows)} onPointerEnter={() => p.show(t.best.arrows)}>
                <small>{count(t.games)} games</small><b>{t.best.notation}</b><span>{t.games === PRACTICE.at(-1) ? `${pct(t.best.chance)} to win` : t.among === 1 ? 'the same choice' : `its ${ordinal(t.among)} choice of ${all()!.at(-1)!.length} to the last one`}</span>
              </button></li>
            )}</For>
          </ol>
        </Show>
      </div>
      <Show when={last()}>{(m) => (
        <details class="tree">
          <summary>Its last turn, five best plays</summary>
          <ol><For each={m().best}>{(b, i) => (
            <li classList={{ played: i() === 0 }}><div class="first"><b>{b.notation}</b><span class="share"><i style={{ width: pct(b.chance) }} /></span><span class="n">{(b.chance * 100).toFixed(1)}%</span></div></li>
          )}</For></ol>
        </details>
      )}</Show>
      <Dice s={s} />
      <Show when={wins}>{(w) => <p class="cap">It knew only the legal moves, then played itself. At first that made it worse: after 1,000 games it beat its own 100-game self just {pct(w()['1000 v 100']!)} of the time. After 10,000 it won {pct(w()['10000 v 100']!)}. The 300,000-game player beats that one {pct(w()['300000 v 10000']!)} of the time. The 2,000,000-game one has a larger network and weighs every roll you could answer with. It beats the one before it {pct(results.master.ahead['2000000 v 300000'])} of the time, which is a lot between good players, because the dice decide so many games. The last one is also told which rolls hit, how strong each block is and how easily a checker gets away, and it looks two rolls ahead. It beats the 2,000,000-game one {pct(results.seer.ahead['5000000 v 2000000'])} of the time.</p>}</Show>
    </section>
  );
}
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;

/** The chance of winning after every turn, with the luckiest roll marked. */
function Fortune(p: { s: Session }) {
  const s = p.s, me = () => (s.you() === 'both' ? 0 : (s.you() as 0 | 1)), W = 300, H = 92;
  const [at, setAt] = createSignal<number | null>(null);
  const points = createMemo(() => { s.base(); const list = s.fortunes().slice(0, s.cursor()); return [0.5, ...list.map((f) => (me() ? 1 - f.light : f.light))]; });
  const x = (i: number) => (points().length < 2 ? 0 : (i / (points().length - 1)) * W), y = (v: number) => 4 + (1 - v) * (H - 8);
  const lucky = createMemo(() => { const f = s.fortunes().slice(0, s.cursor()); let best = -1; f.forEach((v, i) => { if (best < 0 || v.luck > f[best]!.luck) best = i; }); return best >= 0 && f[best]!.luck > 0.02 ? { i: best + 1, luck: f[best]!.luck, turn: s.turns()[best]! } : null; });
  const who = (side: number) => (s.you() === 'both' ? (side ? 'Dark' : 'Light') : side === me() ? 'You' : 'The bot');
  const now = () => points().at(-1)!;
  const spot = () => at() ?? points().length - 1;
  const move = (e: PointerEvent) => { const r = (e.currentTarget as Element).getBoundingClientRect(); setAt(Math.max(0, Math.min(points().length - 1, Math.round(((e.clientX - r.left) / r.width) * (points().length - 1))))); };
  const luckText = () => { const l = lucky(); return l ? `Luckiest roll so far: ${who(l.turn.side)}, ${l.turn.roll.join('-')} on turn ${l.i}, worth ${pct(l.luck)}.` : ''; };
  return (
    <figure class="fortune">
      <figcaption><b>{pct(at() === null ? now() : points()[at()!]!)}</b> {at() === null ? (s.you() === 'both' ? 'chance that light wins' : 'your chance of winning, as the bot sees it') : `after turn ${at()}${at() ? `, ${who(s.turns()[at()! - 1]!.side)} rolled ${s.turns()[at()! - 1]!.roll.join('-')}` : ''}`}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Chance of winning over ${points().length - 1} turns, now ${pct(now())}. ${luckText()}`} onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <line x1="0" x2={W} y1={y(0.5)} y2={y(0.5)} class="mid" />
        <Show when={points().length > 1} fallback={<line x1="0" x2={W} y1={y(0.5)} y2={y(0.5)} class="mid" />}><polyline points={points().map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} /></Show>
      </svg>
      <div class="dots" aria-hidden="true">
        <Show when={lucky()}>{(l) => <i class="lucky" style={{ left: `${(100 * x(l().i)) / W}%`, top: `${(100 * y(points()[l().i] ?? 0.5)) / H}%` }} />}</Show>
        <Show when={points().length > 1}><i style={{ left: `${(100 * x(spot())) / W}%`, top: `${(100 * y(points()[spot()] ?? 0.5)) / H}%` }} /></Show>
      </div>
      <p class="cap">{luckText() || (points().length < 2 ? 'The line starts with the first turn.' : '')}</p>
    </figure>
  );
}
/** How often each face has come up, against an even share. */
function Dice(p: { s: Session }) {
  const faces = createMemo(() => { const n = [0, 0, 0, 0, 0, 0]; for (const t of p.s.turns()) for (const d of t.roll) n[d - 1]!++; return n; });
  const total = () => faces().reduce((a, b) => a + b, 0), top = () => Math.max(1, ...faces(), total() / 6);
  return (
    <details class="fair">
      <summary>Are the dice fair?</summary>
      <div class="faces" role="img" aria-label={`Faces so far: ${faces().map((n, i) => `${i + 1} came up ${n} times`).join(', ')}`}>
        <For each={faces()}>{(n, i) => <div><span class="n">{n}</span><i style={{ height: `${(64 * n) / top()}px` }} /><small>{i() + 1}</small></div>}</For>
        <u style={{ bottom: `${22 + (64 * total()) / 6 / top()}px` }} />
      </div>
      <p class="cap">The line is an even share. Every roll follows from this game's number, {p.s.seed()}, which was set before the first one. The bot is given neither the number nor a coming roll.</p>
    </details>
  );
}
