import type { Kind, Side } from '@nepenthe/board-core/game';
import { KINDS } from '../portrait.ts';
/** One piece, cut from the sheet the page has loaded for that side. Until it arrives, a plain disc with a letter. */
const LETTERS: Partial<Record<Kind, string>> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', crown: 'K' };
export const Face = (p: { kind: Kind; side: Side }) => <i class="face" classList={{ lying: p.kind === 'man' || p.kind === 'crown' || p.kind === 'checker' }} data-side={p.side} data-letter={LETTERS[p.kind]} style={{ '--n': KINDS.indexOf(p.kind) }} />;
