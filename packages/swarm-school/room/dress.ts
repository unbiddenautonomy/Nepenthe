/** Day or night, and the accent. The site keeps both in the browser's own store under the same names, so a choice made there counts here at once, and the other way round. */
import { ACCENTS } from './look.ts';
import { html } from './make.ts';

const root = document.documentElement;

/** Puts the two switches on the page. `changed` is called after every change, wherever it was made. The answer is for the site, which has switches of its own: it dresses the room as itself and puts these away. */
export function dress(into: HTMLElement, changed: () => void): (theme: 'light' | 'dark') => void {
  const night = html('button', { type: 'button', class: 'btn', id: 'night' }), dots = ACCENTS.map((name) => html('button', { type: 'button', 'data-accent': name, 'aria-label': name })), row = html('div', { class: 'sw', role: 'group', 'aria-label': 'Accent colour' }, ...dots);
  const mark = () => { const to = root.dataset['theme'] === 'dark' ? 'Day' : 'Night'; night.textContent = to; night.setAttribute('aria-label', `Switch to ${to.toLowerCase()}`); for (const dot of dots) dot.setAttribute('aria-pressed', String(dot.dataset['accent'] === root.dataset['accent'])); changed(); };
  const keep = (key: 'theme' | 'accent', value: string) => { root.dataset[key] = value; try { localStorage[key] = value; } catch { /* The choice lasts as long as the page. */ } mark(); };
  night.addEventListener('click', () => keep('theme', root.dataset['theme'] === 'dark' ? 'light' : 'dark'));
  for (const dot of dots) dot.addEventListener('click', () => keep('accent', dot.dataset['accent']!));
  addEventListener('storage', ({ key, newValue }) => { if ((key === 'theme' || key === 'accent') && newValue) { root.dataset[key] = newValue; mark(); } });
  into.append(night, row); mark();
  return (theme) => { root.dataset['theme'] = theme; into.hidden = true; mark(); };
}
