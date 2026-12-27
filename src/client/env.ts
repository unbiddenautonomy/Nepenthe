/** Small things every client file shares. */
export const root = document.documentElement;
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const one = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s);
export const all = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)];
export const accent = () => getComputedStyle(root).getPropertyValue('--acc-base').trim();
/** True while a project page is open over this one, or closing. The wall and the instruments rest then. */
export const covered = () => root.classList.contains('open') || root.classList.contains('closing');
/** A heading comes into focus from a blur. */
export function settle(el: Element | null | undefined) {
  if (still || !el) return;
  el.classList.remove('settle');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('settle');
}
