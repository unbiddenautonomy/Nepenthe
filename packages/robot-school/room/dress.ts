/** Day or night, and the accent. The site keeps both in the browser's own store under the same names, so a choice made there counts here at once, and the other way round. */
import { button, el } from './dom.ts';
import { ACCENTS, readInk } from './look.ts';

const root = document.documentElement;

/** The two switches, and `wear`, which is for the site: it has switches of its own, so it dresses the room as itself and puts these away. `changed` is called after every change, wherever it was made. */
export function dress(changed: () => void): { box: HTMLElement; wear(theme: 'light' | 'dark'): void } {
  const night = button('', () => keep('theme', root.dataset['theme'] === 'dark' ? 'light' : 'dark')), dots = ACCENTS.map((name) => { const b = button('', () => keep('accent', name)); b.dataset['accent'] = name; b.setAttribute('aria-label', name); return b; }), row = el('div', { className: 'sw', ariaLabel: 'Accent colour' }, ...dots), box = el('footer', { className: 'dress' }, night, row);
  row.setAttribute('role', 'group');
  function mark(): void { const to = root.dataset['theme'] === 'dark' ? 'Day' : 'Night'; night.textContent = to; night.setAttribute('aria-label', `Switch to ${to.toLowerCase()}`); for (const dot of dots) dot.setAttribute('aria-pressed', String(dot.dataset['accent'] === root.dataset['accent'])); readInk(); changed(); }
  function keep(key: 'theme' | 'accent', value: string): void { root.dataset[key] = value; try { localStorage[key] = value; } catch { /* The choice lasts as long as the page. */ } mark(); }
  addEventListener('storage', ({ key, newValue }) => { if ((key === 'theme' || key === 'accent') && newValue) { root.dataset[key] = newValue; mark(); } });
  mark();
  return { box, wear(theme) { root.dataset['theme'] = theme; box.hidden = true; mark(); } };
}
