/** Plays the page with keys alone, and works out here, without a browser, what its bot has to answer. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { Backgammon, Checkers, Chess, LEVELS, open, PRACTICE, ponder, search, toLink, unpack, type GameId, type Side } from '@nepenthe/board-core';
import { outward } from '../src/follow.ts';

const net = (games: number) => unpack(new Uint8Array(readFileSync(new URL(`../../board-core/nets/practice-${games}.bin`, import.meta.url))));
const nets = PRACTICE.map(net);
type Game = Chess | Checkers | Backgammon;
const answer = (t: Game, level: number, seed: number) => (t instanceof Backgammon ? ponder(level, nets[level]!, t.board, t.side, ...t.roll)[0]!.play : search(t, LEVELS[t.id][level]!, seed).move);
/** The places to press for a move: the piece, then every stop. */
const presses = (t: Game, m: number) => (t instanceof Backgammon ? t.plays()[m]!.hops.map((h) => [outward(t.side, h.from), outward(t.side, h.from - h.die)]) : [t.path(m)]);

export const start = (game: GameId, seed: number, level: number, you: Side) => toLink({ game, seed, level, you, moves: [] });

const here = (page: Page) => page.evaluate(() => { const s = (window as unknown as { check: { here(): { moves(): number[]; over(): unknown; yours(): boolean; needsRoll(): boolean } } }).check.here(); return { moves: [...s.moves()], over: !!s.over(), yours: s.yours(), roll: s.needsRoll() }; });
async function walk(page: Page, place: number) {
  const way = await page.evaluate((to) => {
    const at = document.activeElement as HTMLElement, rows = [...at.closest('.places')!.querySelectorAll('[role=row]')].map((r) => [...r.querySelectorAll('button')].map((b) => +b.dataset.place!));
    const find = (p: number) => { const r = rows.findIndex((x) => x.includes(p)); return [r, rows[r]!.indexOf(p)] as const; };
    const [r0, c0] = find(+at.dataset.place!), [r1, c1] = find(to);
    return { down: r1 - r0, right: c1 - c0 };
  }, place);
  for (let i = 0; i < Math.abs(way.down); i++) await page.keyboard.press(way.down > 0 ? 'ArrowDown' : 'ArrowUp');
  for (let i = 0; i < Math.abs(way.right); i++) await page.keyboard.press(way.right > 0 ? 'ArrowRight' : 'ArrowLeft');
  assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.place), String(place));
}

/** Plays until the end, or for `most` turns, and checks every answer of the bot against our own. */
export async function playOn(page: Page, o: { game: GameId; seed: number; level: number; you: Side; most?: number; between?: (n: number) => Promise<unknown> }) {
  const t = open(o.game, o.seed) as Game;
  // Tab reaches the board like any other control.
  for (let i = 0; i < 30 && !(await page.evaluate(() => document.activeElement?.classList.contains('place'))); i++) await page.keyboard.press('Tab');
  while (!t.result() && t.ply < (o.most ?? 500)) {
    if (t.side !== o.you) {
      const m = answer(t, o.level, o.seed);
      await page.waitForFunction((n) => (window as never as { check: { here(): { moves(): number[] } } }).check.here().moves().length > n, t.ply);
      assert.equal((await here(page)).moves[t.ply], m, `the bot's answer on turn ${t.ply + 1}`);
      t.play(m);
      await o.between?.(t.ply);
      continue;
    }
    const m = answer(t, 2, 1);
    if (t instanceof Backgammon) { await page.keyboard.press('r'); if (!t.plays()[m]!.hops.length) { await page.waitForFunction((n) => (window as never as { check: { here(): { moves(): number[] } } }).check.here().moves().length > n, t.ply); t.play(m); continue; } }
    for (const way of presses(t, m)) for (const place of way) { if ((await here(page)).moves.length > t.ply) break; await walk(page, place); await page.keyboard.press('Enter'); }
    const choose = page.locator('.choose button');
    if (!(t instanceof Backgammon) && t.promotion(m)) { const names = await choose.allInnerTexts(); for (let i = 0; i < names.findIndex((x) => x.trim() === t.promotion(m)); i++) await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); }
    const now = await here(page);
    assert.equal(now.moves[t.ply], m, `our own move on turn ${t.ply + 1}, ${t.notation(m)}. The page says: ${await page.locator('.status').innerText()}`);
    t.play(m);
    if (!(await page.evaluate(() => document.activeElement?.classList.contains('place')))) await page.locator('.slot:not([inert]) .place[tabindex="0"]').focus();
  }
  if (!o.most) assert.equal((await here(page)).over, true);
  return { turns: t.ply, result: t.result(), moves: (await here(page)).moves };
}
