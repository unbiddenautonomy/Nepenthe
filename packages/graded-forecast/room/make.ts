/** Makes an element, with its attributes and what goes inside. Words always go in as text. */
type Inside = Node | string;
type Set = Record<string, string | number | boolean>;
const fill = <E extends Element>(e: E, set: Set, inside: readonly Inside[]): E => { for (const [k, v] of Object.entries(set)) if (v !== false) e.setAttribute(k, v === true ? '' : String(v)); e.append(...inside); return e; };
export const html = <K extends keyof HTMLElementTagNameMap>(name: K, set: Set = {}, ...inside: Inside[]): HTMLElementTagNameMap[K] => fill(document.createElement(name), set, inside);
export const svg = <K extends keyof SVGElementTagNameMap>(name: K, set: Set = {}, ...inside: Inside[]): SVGElementTagNameMap[K] => fill(document.createElementNS('http://www.w3.org/2000/svg', name), set, inside);
export const byId = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
export const say = (e: Element, text: string): void => { if (e.textContent !== text) e.textContent = text; };

/** A row of buttons of which one is pressed. */
export function choice<T extends string | number>(at: HTMLElement, of: readonly (readonly [value: T, label: string])[], now: T, chosen: (value: T) => void): (value: T) => void {
  const all = of.map(([value, label]) => { const b = html('button', { type: 'button' }, label); b.addEventListener('click', () => { show(value); chosen(value); }); return [value, b] as const; });
  const show = (value: T) => { for (const [v, b] of all) b.setAttribute('aria-pressed', String(v === value)); };
  at.replaceChildren(...all.map(([, b]) => b));
  show(now);
  return show;
}
