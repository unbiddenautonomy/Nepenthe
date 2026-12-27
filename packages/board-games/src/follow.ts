/** Follows each piece through a game, so the page can slide the same piece instead of redrawing the board. */
import { Backgammon, BAR, type Change, type Hop, type Position, type Side } from '@nepenthe/board-core';
import { BARS, TAKEN, TRAYS, type Token } from './layout.ts';

/** A backgammon place as the page numbers it, from a side's own count. */
export const outward = (side: Side, own: number) => (own === BAR ? BARS + side : own < 0 ? TRAYS + side : side ? 23 - own : own);
export const inward = (side: Side, place: number) => (place === BARS + side ? BAR : place >= BARS ? null : side ? 23 - place : place);

export function firstTokens(table: Position | Backgammon): Token[] {
  const out: Token[] = [];
  if (table instanceof Backgammon) {
    for (const side of [0, 1] as const) for (let i = 0; i < 25; i++) for (let k = 0; k < table.board[side * 25 + i]!; k++) out.push({ id: out.length, side, kind: 'checker', place: outward(side, i), order: k });
    return out;
  }
  for (let s = 0; s < 64; s++) { const p = table.at(s); if (p) out.push({ id: out.length, ...p, place: s, order: 0 }); }
  return out;
}
const crowd = (tokens: Token[], place: number) => tokens.reduce((n, t) => n + +(t.place === place), 0);
export function applyChanges(tokens: Token[], changes: Change[]): Token[] {
  let out = tokens;
  for (const c of changes) {
    if (c.do === 'move') out = out.map((t) => (t.place === c.from ? { ...t, place: c.to } : t));
    else if (c.do === 'become') out = out.map((t) => (t.place === c.at ? { ...t, kind: c.kind } : t));
    else { const t = out.find((x) => x.place === c.at)!, to = TAKEN + t.side, order = crowd(out, to); out = out.map((x) => (x === t ? { ...x, place: to, order } : x)); }
  }
  return out;
}
export function applyHop(tokens: Token[], side: Side, hop: Hop): { tokens: Token[]; hit: boolean; from: number; to: number } {
  const from = outward(side, hop.from), to = outward(side, hop.from - hop.die);
  const lone = to < BARS ? tokens.find((t) => t.place === to && t.side !== side) : undefined;
  let out = lone ? tokens.map((t) => (t === lone ? { ...t, place: BARS + t.side, order: crowd(tokens, BARS + t.side) } : t)) : tokens;
  const top = out.filter((t) => t.place === from && t.side === side).sort((a, b) => b.order - a.order)[0]!, order = crowd(out, to);
  out = out.map((t) => (t === top ? { ...t, place: to, order } : t));
  return { tokens: out, hit: !!lone, from, to };
}
