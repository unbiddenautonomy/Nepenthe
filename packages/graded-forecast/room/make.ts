/** Makes an element, with its attributes and what goes inside. Words always go in as text. */
type Inside = Node | string;
type Set = Record<string, string | number | boolean>;
const fill = <E extends Element>(e: E, set: Set, inside: readonly Inside[]): E => { for (const [k, v] of Object.entries(set)) if (v !== false) e.setAttribute(k, v === true ? '' : String(v)); e.append(...inside); return e; };
export const html = <K extends keyof HTMLElementTagNameMap>(name: K, set: Set = {}, ...inside: Inside[]): HTMLElementTagNameMap[K] => fill(document.createElement(name), set, inside);
export const svg = <K extends keyof SVGElementTagNameMap>(name: K, set: Set = {}, ...inside: Inside[]): SVGElementTagNameMap[K] => fill(document.createElementNS('http://www.w3.org/2000/svg', name), set, inside);
export const byId = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
export const say = (e: Element, text: string): void => { if (e.textContent !== text) e.textContent = text; };

/** A list of names and what belongs to them. */
export const facts = (...list: readonly (readonly [string, string | Node])[]): HTMLElement => html('dl', { class: 'facts' }, ...list.map(([name, what]) => html('div', {}, html('dt', {}, name), html('dd', {}, what))));

/** A row of buttons of which one is pressed. */
export function choice<T extends string | number>(at: HTMLElement, of: readonly (readonly [value: T, label: string])[], now: T, chosen: (value: T) => void): (value: T) => void {
  const all = of.map(([value, label]) => { const b = html('button', { type: 'button' }, label); b.addEventListener('click', () => { show(value); chosen(value); }); return [value, b] as const; });
  const show = (value: T) => { for (const [v, b] of all) b.setAttribute('aria-pressed', String(v === value)); };
  at.replaceChildren(...all.map(([, b]) => b));
  show(now);
  return show;
}

/** A row of tabs. Each shows the part of the page that has its id, and hides the others. Arrow keys go from one to the next. */
export function tabs<T extends string>(at: HTMLElement, of: readonly (readonly [id: T, name: string, asks?: string])[], now: T, opened: (id: T) => void): (id: T) => void {
  const all = of.map(([id, name, asks]) => {
    const tab = html('button', { type: 'button', role: 'tab', id: `${id}-tab`, 'aria-controls': id }, html('b', {}, name), ...(asks ? [html('small', {}, asks)] : [])), part = byId(id);
    part.setAttribute('role', 'tabpanel'); part.setAttribute('aria-labelledby', `${id}-tab`);
    tab.addEventListener('click', () => { show(id); });
    return { id, tab, part };
  });
  const show = (to: T) => { for (const { id, tab, part } of all) { tab.setAttribute('aria-selected', String(id === to)); tab.tabIndex = id === to ? 0 : -1; part.hidden = id !== to; } opened(to); };
  at.setAttribute('role', 'tablist');
  at.addEventListener('keydown', (e) => {
    const n = all.findIndex(({ tab }) => tab === document.activeElement), to = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: all.length - 1 }[e.key];
    if (n < 0 || to === undefined) return;
    e.preventDefault();
    const { id, tab } = all[(to + all.length) % all.length]!;
    tab.focus(); show(id);
  });
  at.replaceChildren(...all.map(({ tab }) => tab));
  show(now);
  return show;
}
