/** Reads the room's colours and sizes from look.css, so that the canvas and the page never disagree. */
const probe = document.createElement('span');
probe.hidden = true;
export type Colour = 'card' | 'ink' | 'soft' | 'line' | 'accent' | 'hole' | 'yours' | 'between';
/** Colours as the canvas takes them, for the light or dark the visitor is in now. */
export function colours(): Record<Colour, string> {
  if (!probe.isConnected) document.body.append(probe);
  const read = (name: Colour) => { probe.style.color = `var(--${name})`; return getComputedStyle(probe).color; };
  return { card: read('card'), ink: read('ink'), soft: read('soft'), line: read('line'), accent: read('accent'), hole: read('hole'), yours: read('yours'), between: read('between') };
}
export const size = (name: string): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`));
export const narrow = matchMedia('(max-width: 860px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
/** Calls back whenever anything the canvas drew with may have changed. */
export function watchLook(changed: () => void): void {
  new MutationObserver(changed).observe(document.documentElement, { attributes: true });
  for (const query of [narrow, still, matchMedia('(prefers-color-scheme: dark)')]) query.addEventListener('change', changed);
  void document.fonts.ready.then(changed);
}
