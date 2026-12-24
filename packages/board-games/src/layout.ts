/** Where everything lies on each board, in board units, before the board is turned. Both boards draw from this. */
import type { GameId, Kind, Side } from '@nepenthe/board-core/game';

/** A piece the page follows through a game. `place` is a square, a point, or one of the spots beside the board. */
export type Token = { id: number; side: Side; kind: Kind; place: number; order: number };
/** Chess and checkers: 0 to 63, then the taken pieces of each side. */
export const TAKEN = 64;
/** Backgammon: points 0 to 23 as the light side counts them, then each side's bar, then its tray. */
export const BARS = 24, TRAYS = 26;

export type Extent = { wide: number; deep: number; rim: number };
export const extent = (game: GameId): Extent => (game === 'backgammon' ? { wide: 14.5, deep: 10.8, rim: 0.42 } : { wide: 8, deep: 8, rim: 0.62 });
/** Backgammon lies to the left of its tray, so its playing field is a little off centre. */
const SHIFT = -0.62, REACH = 5.32;

export type Spot = { x: number; z: number; y: number; flat: number };
/** The centre of a point's column, and which way its checkers build. */
export function column(point: number): { x: number; up: 1 | -1 } {
  const i = point < 12 ? point : 23 - point, x = i < 6 ? 6.02 - i : 4.98 - i;
  return { x: x + SHIFT, up: point < 12 ? -1 : 1 };
}
/** `count` is how many share the place, so a tall stack can close up. */
export function spot(game: GameId, t: Token, count: number, turned = false): Spot {
  if (game !== 'backgammon') {
    if (t.place < TAKEN) return { x: (t.place & 7) - 3.5, z: 3.5 - (t.place >> 3), y: 0, flat: 1 };
    // Taken pieces stand in rows beside the far half of the board, where the view leaves the most room.
    const side = t.place - TAKEN, row = t.order >> 3, along = (t.order & 7) * 0.72;
    return { x: (side ? 1 : -1) * (5.45 + row * 0.66), z: (turned ? 1 : -1) * (3.4 - along), y: -1, flat: 0 };
  }
  if (t.place >= TRAYS) return { x: 6.64, z: (t.place === TRAYS ? 1 : -1) * (4.95 - t.order * 0.29), y: 0, flat: 0 };
  if (t.place >= BARS) return { x: SHIFT, z: (t.place === BARS ? 1 : -1) * (0.75 + t.order * 0.8), y: 0, flat: 1 };
  const { x, up } = column(t.place), gap = Math.min(0.8, 4.05 / Math.max(1, count - 1));
  return { x, z: up * -1 * (REACH - 0.44 - t.order * gap), y: gap < 0.8 ? t.order * 0.045 : 0, flat: 1 };
}
/** The area a place covers, for touch and for the flat board: its left, top, width and depth. */
export function area(game: GameId, place: number): { x: number; z: number; w: number; d: number } {
  if (game !== 'backgammon') return { x: (place & 7) - 4, z: 3 - (place >> 3), w: 1, d: 1 };
  if (place >= TRAYS) return { x: 6.12, z: place === TRAYS ? 0.35 : -5.3, w: 1.04, d: 4.95 };
  if (place >= BARS) return { x: SHIFT - 0.5, z: place === BARS ? 0.1 : -5.3, w: 1, d: 5.2 };
  const { x, up } = column(place);
  return { x: x - 0.5, z: up === 1 ? -REACH : 0.32, w: 1, d: 5 };
}
export const places = (game: GameId) => (game === 'backgammon' ? 28 : 64);
export function placeAt(game: GameId, x: number, z: number): number | null {
  for (let p = 0; p < places(game); p++) { const a = area(game, p); if (x >= a.x && x < a.x + a.w && z >= a.z && z < a.z + a.d) return p; }
  return null;
}
/** Where a die rests: on the mover's right, in the middle of the board. */
export const dieSpot = (side: Side, i: number, n: number) => ({ x: (side ? -1 : 1) * 3.52 + SHIFT + (i - (n - 1) / 2) * 0.78, z: 0 });
