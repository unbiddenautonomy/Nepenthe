/** Makes an element, with its attributes and what goes inside. Words always go in as text. */
type Inside = Node | string;
const fill = <E extends Element>(e: E, set: Record<string, string | number | boolean>, inside: readonly Inside[]): E => { for (const [k, v] of Object.entries(set)) if (v !== false) e.setAttribute(k, v === true ? '' : String(v)); e.append(...inside); return e; };
export const html = <K extends keyof HTMLElementTagNameMap>(name: K, set: Record<string, string | number | boolean> = {}, ...inside: Inside[]): HTMLElementTagNameMap[K] => fill(document.createElement(name), set, inside);
export const svg = <K extends keyof SVGElementTagNameMap>(name: K, set: Record<string, string | number> = {}, ...inside: Inside[]): SVGElementTagNameMap[K] => fill(document.createElementNS('http://www.w3.org/2000/svg', name), set, inside);
