/** The theme, the levels and unfinished games stay on this device, and nowhere else. */
import { fromLink, type GameId, type Saved } from '@nepenthe/board-core';
const KEY = 'nepenthe.board-games';
type Kept = { theme?: string; stone?: string; sound?: boolean; view?: '3d' | 'flat'; table?: GameId; games?: Partial<Record<GameId, string>> };
const read = (): Kept => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept; } catch { return {}; } };
export const kept = read();
export function keep(more: Kept) { Object.assign(kept, more); try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* storage is off */ } }
export function keptGame(id: GameId): Saved | null { try { const link = kept.games?.[id]; return link ? fromLink(link) : null; } catch { return null; } }
