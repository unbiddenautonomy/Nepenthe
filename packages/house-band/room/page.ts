/** Small helpers for building the page. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export function button(text: string, press: () => void): HTMLButtonElement { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = press; return b; }
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, name = '', ...inside: (Node | string)[]): HTMLElementTagNameMap[K] { const e = document.createElement(tag); e.className = name; e.append(...inside); return e; }
/** The dice and the pin are from Lucide, which anyone may use under the ISC licence. */
const ICONS = {
  dice: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M16 8h.01M8 8h.01M8 16h.01M16 16h.01M12 12h.01"/>',
  pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
};
export function icon(name: keyof typeof ICONS): HTMLElement { const s = make('span', 'icon'); s.ariaHidden = 'true'; s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`; return s; }

/**
 * A button that does something for as long as it is held, by pointer or by key. A screen reader presses and lets go in
 * one go, so for that the button stays on until it is pressed again.
 */
export function hold(b: HTMLButtonElement, on: () => void, off: () => void): void {
  let held = false, touched = false;
  const start = () => { if (!held && !b.disabled) { held = true; b.ariaPressed = 'true'; on(); } }, end = () => { if (held) { held = false; b.ariaPressed = 'false'; off(); } };
  b.ariaPressed = 'false';
  b.onpointerdown = (e) => { if (e.button) return; touched = true; b.setPointerCapture(e.pointerId); start(); };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = end; b.onblur = end;
  b.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); touched = true; start(); } };
  b.onkeyup = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); end(); } };
  b.onclick = () => { if (touched) touched = false; else if (held) end(); else start(); };
  // A long press on a phone would open its menu.
  b.oncontextmenu = (e) => e.preventDefault();
}

/** What the page keeps on this device between visits. A browser may refuse, and then it lasts until the page is closed. */
const loose = new Map<string, string>();
export const kept = {
  get(name: string): string | null { try { return localStorage.getItem(`house-band-${name}`) ?? loose.get(name) ?? null; } catch { return loose.get(name) ?? null; } },
  set(name: string, text: string): void { loose.set(name, text); try { localStorage.setItem(`house-band-${name}`, text); } catch { /* It is in `loose`. */ } },
};
/** The same for one tab, so that loading the page again brings back what was there. */
export const tab = {
  get(): string | null { try { return sessionStorage.getItem('house-band'); } catch { return null; } },
  set(text: string): void { try { sessionStorage.setItem('house-band', text); } catch { /* A reload starts afresh. */ } },
};
