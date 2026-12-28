/** Where each piece stands in its sheet of pictures. The flat board and the script that draws the sheets share this. */
import type { Kind } from '@nepenthe/board-core/game';
export const KINDS: Kind[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn', 'man', 'crown', 'checker'];
/** One picture, in squares of the board, and how far above its lower edge the middle of the foot is. */
export const CELL = { wide: 1.2, high: 1.3, foot: 0.3 };
