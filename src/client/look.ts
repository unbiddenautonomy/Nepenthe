/** Day or night, the accent, and the plates: entrances, folded corners and the light that follows the pointer. */
import { all, one, root, still } from './env.ts';

const keep = (k: 'theme' | 'accent', v: string) => { root.dataset[k] = v; try { localStorage[k] = v; } catch { /* storage is off */ } };
const theme = one<HTMLButtonElement>('#theme');
const label = () => {
  const to = root.dataset.theme === 'light' ? 'Night' : 'Day';
  if (theme) { theme.textContent = to; theme.setAttribute('aria-label', `Switch to ${to.toLowerCase()}`); }
};
theme?.addEventListener('click', () => { keep('theme', root.dataset.theme === 'light' ? 'dark' : 'light'); label(); });
label();

const row = one('.sw');
if (row) {
  const dots = all<HTMLButtonElement>('button', row);
  const mark = () => dots.forEach((d) => d.setAttribute('aria-pressed', String(d.dataset.accentTo === root.dataset.accent)));
  // On a phone the row shows one dot, and the first tap opens the seven.
  const small = matchMedia('(max-width:760px)');
  row.addEventListener('click', (e) => {
    const dot = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!dot) return;
    if (small.matches && !row.classList.contains('open')) { row.classList.add('open'); return; }
    row.classList.remove('open');
    keep('accent', dot.dataset.accentTo!);
    mark();
  });
  document.addEventListener('pointerdown', (e) => { if (!row.contains(e.target as Node)) row.classList.remove('open'); });
  row.addEventListener('keydown', (e) => { if (e.key === 'Escape') row.classList.remove('open'); });
  mark();
}

const enter = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('seen'); enter.unobserve(e.target); } }, { threshold: 0.12 });
const bend = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { setTimeout(() => e.target.classList.add('bent'), still ? 0 : 500); bend.unobserve(e.target); } }, { threshold: 0.3 });
/** Also called on markup the portal brings in. */
export function dress(from: ParentNode = document) {
  for (const el of all('.in', from)) enter.observe(el);
  for (const el of all('.hud', from)) {
    if (!one(':scope > .fold', el)) el.insertAdjacentHTML('beforeend', '<i class="fold" aria-hidden="true"></i>');
    bend.observe(el);
  }
}
dress();
document.addEventListener('pointermove', (e) => {
  const plate = (e.target as Element).closest?.<HTMLElement>('.hud');
  if (!plate) return;
  const r = plate.getBoundingClientRect();
  plate.style.setProperty('--hx', `${e.clientX - r.left}px`);
  plate.style.setProperty('--hy', `${e.clientY - r.top}px`);
}, { passive: true });

// The eye in the name looks toward the pointer.
const eye = one('.hero .eye');
if (eye) addEventListener('pointermove', (e) => {
  const r = eye.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2, d = Math.hypot(x, y) || 1, k = Math.min(1, d / 160);
  eye.style.setProperty('--ex', ((x / d) * k).toFixed(2));
  eye.style.setProperty('--ey', ((y / d) * k).toFixed(2));
}, { passive: true });

// The first screen's typed line.
const typed = one('.ty');
if (typed && !still) {
  const words = typed.dataset.words!.split('|');
  let w = 0, n = words[0]!.length, erase = true;
  const step = () => {
    const word = words[w]!;
    root.dataset.word = String(w); // the light beside the title acts it out
    n += erase ? -1 : 1;
    typed.textContent = word.slice(0, n);
    let wait = erase ? 45 : 85;
    if (!erase && n === word.length) { erase = true; wait = 1500; }
    else if (erase && n === 0) { erase = false; w = (w + 1) % words.length; wait = 260; }
    setTimeout(step, wait);
  };
  setTimeout(step, 1500);
}
