/** The droid. It hovers, looks at the pointer, twirls now and then, and for now answers everything with one line. */
import { one, still } from './env.ts';
const LINE = 'jalsa toh rehvana';
const box = one('#droid')!, bot = one<HTMLButtonElement>('.bot', box)!, chat = one('#chat', box)!, log = one('.clog', box)!, bubble = one('.say', box)!, eyes = one<SVGGElement>('#eyes', box)!;
const input = one<HTMLInputElement>('input', chat)!;

const add = (text: string, kind: string) => { const p = document.createElement('p'); p.className = kind; p.textContent = text; log.append(p); log.scrollTop = log.scrollHeight; return p; };
const answer = () => {
  const p = add('···', 'b dots');
  bot.classList.add('talk');
  setTimeout(() => { p.className = 'b'; p.textContent = LINE; bot.classList.remove('talk'); log.scrollTop = log.scrollHeight; }, still ? 0 : 650);
};
const show = (on: boolean) => {
  chat.hidden = !on;
  bot.setAttribute('aria-expanded', String(on));
  bot.setAttribute('aria-label', on ? 'Close the droid' : 'Open the droid');
  if (!on) return;
  if (!log.children.length) answer();
  input.focus({ preventScroll: true });
};
bot.addEventListener('click', () => {
  bubble.classList.remove('on');
  bot.classList.remove('spin'); void bot.offsetWidth; bot.classList.add('spin');
  show(!!chat.hidden);
});
const leave = () => { show(false); bot.focus(); };
one('[data-shut]', chat)!.addEventListener('click', leave);
chat.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); leave(); } });
one<HTMLFormElement>('form', chat)!.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  add(text, 'u');
  input.value = '';
  answer();
});
// It speaks up once a visit, not on every page.
let greeted = false;
try { greeted = !!sessionStorage.greeted; sessionStorage.greeted = '1'; } catch { /* storage is off */ }
if (!greeted) setTimeout(() => { if (chat.hidden) { bubble.classList.add('on'); setTimeout(() => bubble.classList.remove('on'), 5200); } }, 2600);
if (!still) addEventListener('pointermove', (e) => {
  const r = bot.getBoundingClientRect(), dx = e.clientX - (r.left + 36), dy = e.clientY - (r.top + 32), l = Math.hypot(dx, dy) || 1;
  eyes.style.transform = `translate(${((dx / l) * 4).toFixed(1)}px,${((dy / l) * 3).toFixed(1)}px)`;
}, { passive: true });
