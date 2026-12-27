import { For, type JSX } from 'solid-js';

export type Won = 0 | 1 | 2 | 3;
export const MEDALS: Record<Won, string> = { 0: 'No medal', 1: 'Bronze', 2: 'Silver', 3: 'Gold' };
/** A medal says which it is by its bars as well as its colour: one for bronze, two for silver, three for gold. Without one there is an empty ring. */
export function Medal(p: { of: Won; size?: number; bare?: boolean }): JSX.Element {
  const bars = () => Array.from({ length: p.of }, (_, i) => 16 + (i - (p.of - 1) / 2) * 5);
  return (
    <svg class="medal" data-medal={p.of} viewBox="0 0 32 32" width={p.size ?? 20} height={p.size ?? 20} role={p.bare ? undefined : 'img'} aria-label={p.bare ? undefined : MEDALS[p.of]} aria-hidden={p.bare ? 'true' : undefined}>
      <circle class="rim" cx="16" cy="16" r="14" /><circle class="face" cx="16" cy="16" r="11" /><path class="sheen" d="M8.6 13.4a8 8 0 0 1 6-5.6" />
      <For each={bars()}>{(y) => <path class="bar" d={`M11 ${y + 1.6}L16 ${y - 1.6}L21 ${y + 1.6}`} />}</For>
    </svg>
  );
}
