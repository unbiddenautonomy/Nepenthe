import { For } from 'solid-js';
import { sideView } from '../../themes/stand-in/shapes.ts';
/** The side view of each chess piece, drawn once and used by every square. */
export function PieceShapes() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <For each={['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const}>{(kind) => {
        const v = sideView(kind);
        return <symbol id={`piece-${kind}`} viewBox="-50 -98 100 104" overflow="visible"><path class="halo" d={v.body} /><path class="body" d={v.body} /><path class="ring" d={v.ring} /><path class="bare" d={v.bare} /></symbol>;
      }}</For>
      <linearGradient id="fill-0" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="lo-0" /><stop offset=".34" class="hi-0" /><stop offset="1" class="lo-0" /></linearGradient>
      <linearGradient id="fill-1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="lo-1" /><stop offset=".34" class="hi-1" /><stop offset="1" class="lo-1" /></linearGradient>
    </svg>
  );
}
