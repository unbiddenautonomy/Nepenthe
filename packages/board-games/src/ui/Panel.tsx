/** The other side of the table: what it says, who it thinks is ahead, what it expects, and how it got there. */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import { balance, LEVELS, scoreText, standing, verdict, type Branch, type Position } from '@nepenthe/board-core';
import type { Arrow, Session } from '../session.ts';
import levels from '../../../board-core/results/levels.json';

const count = (n: number) => n.toLocaleString('en-US');
/** A run of moves. Each stays whole, so O-O or 11-15 never breaks across lines. */
const Run = (p: { moves: string[]; end?: string }) => <For each={p.moves}>{(m, i) => <><span class="one">{m}{i() < p.moves.length - 1 ? p.end : ''}</span> </>}</For>;

export function headline(s: Session): string {
  const b = s.base(), you = s.you(), end = s.over();
  if (!s.live()) return `Move ${s.cursor()} of ${s.moves().length}`;
  if (end) return end.winner === null ? 'A draw' : you === 'both' ? `${end.winner ? 'Dark' : 'Light'} wins` : end.winner === you ? 'You win' : 'The bot wins';
  if (s.thinking()) return s.needsRoll() ? 'The bot rolls' : 'Thinking';
  const who = you === 'both' ? `${b.side ? 'Dark' : 'Light'} to ${s.needsRoll() ? 'roll' : 'move'}` : s.needsRoll() ? 'Your roll' : 'Your move';
  return b.alarm !== null ? `Check. ${who}` : who;
}
export function underline(s: Session): string {
  const end = s.over(), b = s.base();
  if (s.trouble()) return `${s.trouble()} You can still play a friend here.`;
  if (s.notice()) return s.notice();
  if (s.live() && end) return end.reason[0]!.toUpperCase() + end.reason.slice(1) + '.';
  if (s.hint()) return s.hint()!.text;
  const last = s.log().at(-1)?.words, told = last && last[0]!.toUpperCase() + last.slice(1) + '.';
  if (!s.live()) return told ?? 'The start of the game.';
  if (s.mustTake()) return 'You must take. The pieces that can are marked.';
  if (s.id === 'backgammon' && s.needsRoll() && !s.moves().length) return 'One die each. The higher starts with both.';
  if (s.id !== 'backgammon' && s.comment()) return s.comment();
  if (s.id === 'backgammon' && s.yours() && !s.needsRoll()) {
    const roll = s.dice()!.roll;
    return s.moves().length ? `${roll.join(' and ')} to play.` : `${Math.max(...roll)} beats ${Math.min(...roll)}. ${s.you() === 'both' ? (b.side ? 'Dark starts' : 'Light starts') : 'You start'} with both.`;
  }
  return told ?? 'Touch a piece to see where it can go.';
}

export function Status(p: { s: Session }) {
  return (
    <div class="status">
      <h2 classList={{ busy: p.s.thinking() }}>{headline(p.s)}</h2>
      <p>{underline(p.s)}</p>
    </div>
  );
}

/** A short run of moves from some ply, as a player would write it, with its arrows. */
function readLine(s: Session, ply: number, moves: number[], most: number): { text: string[]; arrows: Arrow[] } {
  return s.lookAt(ply, (t) => {
    const pos = t as Position, text: string[] = [], arrows: Arrow[] = [];
    let n = 0;
    for (const m of moves.slice(0, most)) {
      if (!pos.legal().includes(m)) break;
      const path = pos.path(m);
      text.push(pos.notation(m)); arrows.push({ from: path[0]!, to: path.at(-1)!, faint: n > 0 });
      pos.play(m); n++;
    }
    while (n--) pos.undo();
    return { text, arrows };
  });
}
/** What the search bot says about the position on the board now. */
export function expected(s: Session) {
  const b = s.base(), step = s.steps().at(-1), t = s.thought();
  if (s.id === 'backgammon' || s.you() === 'both' || !s.live()) return null;
  if (s.thinking() && step) return { ...readLine(s, b.ply, step.line, 5), score: step.score, positions: step.positions, depth: step.depth, limit: LEVELS[s.id][s.level()]!.positions };
  if (t && t.ply + 1 === b.ply) return { ...readLine(s, b.ply, t.of.line.slice(1), 4), score: t.of.score, positions: t.of.positions, depth: t.of.depth, limit: LEVELS[s.id][s.level()]!.positions };
  return null;
}

export function SearchView(p: { s: Session; showing: boolean; show: (v: boolean) => void }) {
  const s = p.s, now = createMemo(() => expected(s)), [open, setOpen] = createSignal(false);
  const bot = () => (s.you() === 0 ? 1 : 0);
  const light = () => { const n = now(); if (!n) return 50; const b = balance(n.score); return bot() === 0 ? b : 100 - b; };
  return (
    <section class="mind" aria-label="What the bot thinks">
      <div class="ahead">
        <div class="bar" role="img" aria-label={now() ? standing(now()!.score, 'The bot', 'You', s.id) : 'Level so far'}><i style={{ width: `${light()}%` }} /></div>
        <p>{now() ? standing(now()!.score, 'The bot', 'You', s.id) : 'It has not thought yet.'}</p>
      </div>
      <dl>
        <div><dt>It expects</dt><dd class="line"><Run moves={now()?.text.length ? now()!.text : ['\u2013']} /></dd></div>
        <div><dt>Positions looked at</dt><dd>{now() ? `${count(now()!.positions)} of ${count(now()!.limit)}` : '\u2013'}</dd></div>
      </dl>
      <div class="row">
        <button type="button" class="quiet" aria-pressed={p.showing} disabled={!now()?.arrows.length} onClick={() => p.show(!p.showing)}>{p.showing ? 'Hide its line' : 'Show its line'}</button>
        <button type="button" class="quiet" aria-expanded={open()} disabled={!s.thought()} onClick={() => setOpen(!open())}>{open() ? 'Close its search' : 'Look inside'}</button>
      </div>
      <Show when={open() && s.thought()}><Tree s={s} /></Show>
    </section>
  );
}

function Tree(p: { s: Session }) {
  type Row = { b: Branch; name: string; why: string; replies: { name: string; score: string; mark: string }[]; hidden: number };
  const rows = createMemo((): Row[] => {
    const t = p.s.thought();
    if (!t || t.ply >= p.s.base().ply) return [];
    return p.s.lookAt(t.ply, (table) => {
      const pos = table as Position;
      return t.of.tree.map((b) => {
        const name = pos.notation(b.move);
        pos.play(b.move);
        const legal = new Set(pos.legal()), cut = b.bound !== 'exact', order = cut ? b.replies.toReversed() : b.replies.toSorted((x, y) => x.score - y.score);
        const replies = order.filter((r) => legal.has(r.move)).slice(0, 4).map((r) => ({ name: pos.notation(r.move), score: scoreText(r.score), mark: r.bound === 'exact' ? '' : r.bound === 'least' ? 'dropped' : 'answer' }));
        const why = verdict(pos, b);
        pos.undo();
        return { b, name, why, replies, hidden: b.replies.length - replies.length };
      });
    });
  });
  const most = () => Math.max(1, ...rows().map((r) => r.b.positions));
  return (
    <div class="tree">
      <p class="cap">Its best first moves, and the replies it looked at. Grey ones were dropped. The last number counts the positions under each. Scores are for the bot, in {p.s.id === 'chess' ? 'pawns' : 'men'}.</p>
      <ol>
        <For each={rows()}>{(r, i) => (
          <li classList={{ dropped: r.b.bound !== 'exact' && i() > 0, played: i() === 0 }}>
            <div class="first"><b>{r.name}</b><span>{r.b.bound === 'most' ? `${scoreText(r.b.score)} at best` : scoreText(r.b.score)}</span><span class="share" title={`${count(r.b.positions)} positions`}><i style={{ width: `${Math.max(1.5, (100 * r.b.positions) / most())}%` }} /></span><span class="n">{count(r.b.positions)}</span></div>
            <Show when={r.replies.length}><ul>
              <For each={r.replies}>{(q) => <li classList={{ dropped: q.mark === 'dropped', answer: q.mark === 'answer' }}>{q.name} <span>{q.mark === 'dropped' ? 'dropped' : q.score}</span></li>}</For>
              <Show when={r.hidden > 0}><li class="dropped">{r.hidden} more</li></Show>
            </ul></Show>
            <Show when={r.why}><p>{r.why}</p></Show>
          </li>
        )}</For>
      </ol>
      <Tested game={p.s.id as 'chess' | 'checkers'} />
    </div>
  );
}
type Score = { level: string; against: string; games: number; score: number };
function Tested(p: { game: 'chess' | 'checkers' }) {
  const list = () => (levels as Partial<Record<string, Score[]>>)[p.game] ?? [];
  return <p class="cap">Tested against itself: <For each={list()}>{(l, i) => <>{i() ? ', ' : ''}{l.level} scored {l.score}% against {l.against}</>}</For>, over {list()[0]?.games} games each.</p>;
}

/** A row of choices where exactly one is on. */
export function Choice<T extends string | number>(p: { name: string; label: string; value: T; options: { value: T; label: JSX.Element; about?: string }[]; pick: (v: T) => void; class?: string }) {
  return (
    <fieldset class={`choice ${p.class ?? ''}`}>
      <legend>{p.label}</legend>
      <div>
        <For each={p.options}>{(o) => <label title={o.about}><input type="radio" name={p.name} checked={p.value === o.value} onChange={() => p.pick(o.value)} /><span>{o.label}</span></label>}</For>
      </div>
    </fieldset>
  );
}

/** Every move so far. Tapping one looks back at it. */
export function Moves(p: { s: Session }) {
  const s = p.s, first = () => s.first();
  return (
    <div class="moves">
      <input type="range" aria-label="Look through the game" min={0} max={s.moves().length} value={s.cursor()} onInput={(e) => s.goTo(+e.currentTarget.value)} aria-valuetext={s.cursor() ? s.log().at(-1)?.words : 'the start'} />
      <div class="row">
        <button type="button" class="quiet" disabled={!s.cursor()} onClick={() => s.goTo(s.cursor() - 1)}>Back</button>
        <button type="button" class="quiet" disabled={!s.moves().length} onClick={() => (s.auto() ? s.pause() : s.play())}>{s.auto() ? 'Pause' : s.live() ? 'Replay' : 'Play on'}</button>
        <button type="button" class="quiet" disabled={s.live()} onClick={() => s.goTo(s.cursor() + 1)}>Next</button>
        <Show when={!s.live()}><button type="button" class="strong" onClick={() => s.continueHere()}>Continue from here</button></Show>
      </div>
      <p class="score"><Run moves={s.log().map((l) => l.notation).slice(-12)} end={s.id === 'backgammon' ? ';' : ''} /><span class="sr">{first() ? 'Dark began.' : 'Light began.'}</span></p>
    </div>
  );
}
