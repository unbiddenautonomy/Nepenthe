/** The tuner: a strip the browser scrolls and snaps. This keeps the needle, knob, colours and loop in step with it. */
import { playLoop } from './loops.ts';
const root = document.querySelector<HTMLElement>('[data-tuner]');
if (root) {
  const strip = root.querySelector<HTMLElement>('[data-strip]')!;
  const dial = root.querySelector<HTMLElement>('[data-dial]')!;
  const knob = root.querySelector<HTMLButtonElement>('[data-knob]')!;
  const slides = [...strip.children] as HTMLElement[];
  const stations = [...root.querySelectorAll<HTMLAnchorElement>('[data-station]')];
  const last = slides.length - 1;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let now = -1;
  let visible = true;

  const place = () => strip.scrollLeft / Math.max(1, slides[1]?.offsetLeft ?? strip.clientWidth);
  const follow = () => {
    const at = Math.min(last, Math.max(0, place()));
    dial.style.setProperty('--at', at.toFixed(3));
    const i = Math.round(at);
    if (i === now) return;
    now = i;
    document.body.dataset.paint = slides[i]!.dataset.paint;
    stations.forEach((s, k) => (k === i ? s.setAttribute('aria-current', 'true') : s.removeAttribute('aria-current')));
    knob.setAttribute('aria-label', `Next project. Now ${stations[i]!.textContent}`);
    slides.forEach((s, k) => s.toggleAttribute('data-now', k === i));
    if (visible) playLoop(slides[i]!.querySelector('video'));
  };
  const turnTo = (i: number, smooth = true) =>
    strip.scrollTo({ left: slides[Math.min(last, Math.max(0, i))]!.offsetLeft, behavior: smooth && !still.matches ? 'smooth' : 'instant' });

  strip.addEventListener('scroll', follow, { passive: true });
  let width = strip.clientWidth;
  new ResizeObserver(() => { if (strip.clientWidth !== width) { width = strip.clientWidth; turnTo(Math.max(0, now), false); } }).observe(strip);
  stations.forEach((s, i) => s.addEventListener('click', (e) => { e.preventDefault(); turnTo(i); }));
  root.addEventListener('keydown', (e) => {
    const to = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    turnTo(to);
  });

  // The knob: drag to turn, or press for the next channel.
  let from: { x: number; at: number; moved: boolean } | null = null;
  let dragged = false;
  knob.addEventListener('pointerdown', (e) => { from = { x: e.clientX, at: now, moved: false }; knob.setPointerCapture(e.pointerId); });
  knob.addEventListener('pointermove', (e) => {
    if (!from) return;
    const steps = Math.round((e.clientX - from.x) / 48);
    if (Math.abs(e.clientX - from.x) > 8) from.moved = true;
    if (from.moved) turnTo(from.at + steps);
  });
  const drop = () => { dragged = !!from?.moved; from = null; };
  knob.addEventListener('pointerup', drop);
  knob.addEventListener('pointercancel', drop);
  knob.addEventListener('click', () => { if (dragged) { dragged = false; return; } turnTo(now === last ? 0 : now + 1); });

  new IntersectionObserver(([e]) => { visible = e!.isIntersecting; playLoop(visible ? slides[Math.max(0, now)]!.querySelector('video') : null); }, { threshold: 0.3 }).observe(strip);
  follow();
}
