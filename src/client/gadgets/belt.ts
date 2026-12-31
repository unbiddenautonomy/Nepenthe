/** Every project rides past on a belt. Scrolling drives it, dragging moves it, and a click opens the one under the pointer. */
import { still } from '../env.ts';
import { clamp, page, type Frame } from './shared.ts';

const PITCH = 124, SPEED = 28.6;
export function belt(el: HTMLElement): Frame {
  const box = el.querySelector<HTMLElement>('.belt')!, run = box.querySelector<HTMLElement>('.run')!, own = [...box.querySelectorAll<HTMLAnchorElement>('.it')];
  let items = own, wide = 0, at = 0, speed = SPEED, held = false, moved = 0, focused = -1;
  let drag: { id: number; x: number; from: number; last: number; v: number } | null = null;
  const place = () => {
    const all = items.length * PITCH;
    at = ((at % all) + all) % all;
    items.forEach((a, i) => { let X = (i * PITCH + at) % all; if (X > all - PITCH) X -= all; a.style.transform = `translateX(${X.toFixed(1)}px)`; });
    run.style.setProperty('--bx', `${at.toFixed(1)}px`);
  };
  /** Enough copies to fill the belt. Only the first set is read out or reached with the Tab key. */
  const fill = () => {
    const w = box.clientWidth;
    if (!w || w === wide) return;
    wide = w;
    for (const a of items) if (!own.includes(a)) a.remove();
    items = [...own];
    while (items.length * PITCH < wide + PITCH * 2) for (const a of own) { const copy = a.cloneNode(true) as HTMLAnchorElement; copy.tabIndex = -1; copy.setAttribute('aria-hidden', 'true'); box.append(copy); items.push(copy); }
    place();
  };
  fill();
  new ResizeObserver(fill).observe(box);
  own.forEach((a, i) => { a.addEventListener('focus', () => { if (a.matches(':focus-visible')) { focused = i; box.scrollLeft = 0; if (still) { at = wide / 2 - 56 - i * PITCH; place(); } } }); a.addEventListener('blur', () => { focused = -1; }); });
  box.addEventListener('pointerenter', (e) => { held = e.pointerType === 'mouse'; });
  box.addEventListener('pointerleave', () => { held = false; });
  box.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { id: e.pointerId, x: e.clientX, from: at, last: e.clientX, v: 0 }; moved = 0; });
  // The end of a drag is not a click.
  box.addEventListener('click', (e) => { if (moved > 5) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    moved = Math.max(moved, Math.abs(e.clientX - drag.x));
    if (moved <= 5) return;
    box.classList.add('drag');
    at = drag.from + e.clientX - drag.x; drag.v = (e.clientX - drag.last) * 50; drag.last = e.clientX;
    if (still) place();
  }, { passive: true });
  const end = (e: PointerEvent) => { if (!drag || e.pointerId !== drag.id) return; if (moved > 5) speed = clamp(drag.v, -900, 900); drag = null; box.classList.remove('drag'); };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  return (dt) => {
    if (focused >= 0) { const all = items.length * PITCH, X = (((focused * PITCH + at) % all) + all) % all; at += (wide / 2 - 56 - X) * Math.min(1, dt * 8 || 1); }
    else if (!drag) { speed += ((held ? 0 : SPEED) + page.drift * 0.35 - speed) * Math.min(1, dt * 3.2); at += speed * dt; }
    place();
  };
}
