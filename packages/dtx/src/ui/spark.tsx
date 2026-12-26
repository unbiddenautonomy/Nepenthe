import { createMemo, Show, type JSX } from 'solid-js';

/** The day as one thin line, up or down in colour by how it stands. It has no scale, because a row beside it says the price. */
export function Spark(p: { of: readonly number[]; way: number; w: number; h: number }): JSX.Element {
  const path = createMemo(() => { const all = p.of, low = Math.min(...all), tall = Math.max(...all) - low || 1; return all.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, all.length - 1) * p.w).toFixed(1)} ${(p.h - 2 - (v - low) / tall * (p.h - 4)).toFixed(1)}`).join(''); });
  return <svg class="spark" classList={{ up: p.way > 0, down: p.way < 0 }} viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="none" aria-hidden="true"><Show when={p.of.length > 1}><path d={path()} vector-effect="non-scaling-stroke" /></Show></svg>;
}
