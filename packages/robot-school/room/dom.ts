/** The few helpers the page builds itself with. Text is always set as text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...inside);
  return made;
}
export function button(name: string, press: () => void): HTMLButtonElement { const b = el('button', { type: 'button' }, name); b.addEventListener('click', press); return b; }
